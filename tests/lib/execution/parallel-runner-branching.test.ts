import { test, expect } from 'vitest';
import '@/lib/execution/executors/index'; // register executors
import { runParallel, type ExecutionEngine } from '@/lib/execution/parallel-runner';
import { ExecutionEventEmitter } from '@/lib/execution/events';
import { registerNodeExecutor } from '@/lib/execution/node-executor';

// Routers, loops, error handling and human review, driven through runParallel.

function makeEngine(overrides?: Partial<ExecutionEngine>): ExecutionEngine {
  return {
    emitter: new ExecutionEventEmitter(),
    control: { current: 'running' },
    errorRecovery: { current: null },
    reviewDecision: { current: null },
    ...overrides,
  };
}

function makeNode(id: string, type: string, data: Record<string, unknown> = {}) {
  return { id, type, position: { x: 0, y: 0 }, data: { name: type, ...data } };
}

// Test-only node types
const flakyFailuresLeft: Record<string, number> = {};
registerNodeExecutor({
  type: 'test-echo',
  async execute({ nodeData, inputs }) {
    return { output: `${inputs.join('+')}${nodeData.suffix ?? ''}` };
  },
});
registerNodeExecutor({
  type: 'test-flaky',
  async execute({ nodeId, inputs }) {
    if ((flakyFailuresLeft[nodeId] ?? 0) > 0) {
      flakyFailuresLeft[nodeId]--;
      throw new Error('flaky failure');
    }
    return { output: inputs.join('+') };
  },
});

function track(engine: ExecutionEngine) {
  const started: string[] = [];
  const outputs: Record<string, string> = {};
  const logs: string[] = [];
  engine.emitter.on('node:start', e => { started.push(e.nodeId); });
  engine.emitter.on('node:complete', e => { outputs[e.nodeId] = e.output; });
  engine.emitter.on('log:append', e => { logs.push(e.message); });
  return { started, outputs, logs };
}

function keywordRouter(id: string, extra: Record<string, unknown> = {}) {
  return makeNode(id, 'router', {
    strategy: 'keyword',
    routes: [
      { id: 'route-weather', label: 'Weather', condition: { type: 'keyword', keywords: ['weather'], matchMode: 'any' } },
      { id: 'route-travel', label: 'Travel', condition: { type: 'keyword', keywords: ['flight'], matchMode: 'any' } },
    ],
    ...extra,
  });
}

test('router: only the matched branch runs, including nodes further down it', async () => {
  const engine = makeEngine();
  const { started, outputs } = track(engine);

  const nodes = [
    makeNode('prompt', 'prompt', { text: 'what is the weather today?' }),
    keywordRouter('router'),
    makeNode('weather', 'test-echo', { suffix: '|weather' }),
    makeNode('travel', 'test-echo', { suffix: '|travel' }),
    makeNode('travel-2', 'test-echo', { suffix: '|travel-2' }),
    makeNode('result', 'result'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'router' },
    { id: 'e2', source: 'router', target: 'weather', sourceHandle: 'route-weather' },
    { id: 'e3', source: 'router', target: 'travel', sourceHandle: 'route-travel' },
    { id: 'e4', source: 'travel', target: 'travel-2' },
    { id: 'e5', source: 'weather', target: 'result' },
    { id: 'e6', source: 'travel-2', target: 'result' },
  ];

  await runParallel(nodes, edges, engine);

  expect(started).toContain('weather');
  expect(started).not.toContain('travel');
  expect(started).not.toContain('travel-2');
  // The join node runs once, with only the matched branch's output
  expect(started.filter(id => id === 'result')).toHaveLength(1);
  expect(outputs.result).toContain('|weather');
  expect(outputs.result).not.toContain('travel');
});

test('router: ignores a route left in node data by a previous run', async () => {
  const engine = makeEngine();
  const { started } = track(engine);

  const nodes = [
    makeNode('prompt', 'prompt', { text: 'book me a flight' }),
    keywordRouter('router', { executedRoute: 'route-weather' }),
    makeNode('weather', 'test-echo'),
    makeNode('travel', 'test-echo'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'router' },
    { id: 'e2', source: 'router', target: 'weather', sourceHandle: 'route-weather' },
    { id: 'e3', source: 'router', target: 'travel', sourceHandle: 'route-travel' },
  ];

  await runParallel(nodes, edges, engine);

  expect(started).toContain('travel');
  expect(started).not.toContain('weather');
});

test('router: default route is followed when nothing matches', async () => {
  const engine = makeEngine();
  const { started } = track(engine);

  const nodes = [
    makeNode('prompt', 'prompt', { text: 'hello there' }),
    keywordRouter('router', { defaultRoute: 'default' }),
    makeNode('weather', 'test-echo'),
    makeNode('fallback', 'test-echo'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'router' },
    { id: 'e2', source: 'router', target: 'weather', sourceHandle: 'route-weather' },
    { id: 'e3', source: 'router', target: 'fallback', sourceHandle: 'default' },
  ];

  await runParallel(nodes, edges, engine);

  expect(started).toContain('fallback');
  expect(started).not.toContain('weather');
});

function loopGraph(loopData: Record<string, unknown>) {
  return {
    nodes: [
      makeNode('prompt', 'prompt', { text: 'draft' }),
      makeNode('loop', 'loop', { currentIteration: 0, ...loopData }),
      makeNode('body', 'test-echo', { suffix: '!' }),
      makeNode('result', 'result'),
    ],
    edges: [
      { id: 'e1', source: 'prompt', target: 'loop' },
      { id: 'e2', source: 'loop', target: 'body', sourceHandle: 'continue' },
      { id: 'e3', source: 'body', target: 'loop' },
      { id: 'e4', source: 'loop', target: 'result', sourceHandle: 'exit' },
    ],
  };
}

test('loop: body runs once per iteration and each pass builds on the last', async () => {
  const engine = makeEngine();
  const { started, outputs } = track(engine);
  const { nodes, edges } = loopGraph({ maxIterations: 3 });

  await runParallel(nodes, edges, engine);

  expect(started.filter(id => id === 'body')).toHaveLength(3);
  // The loop is evaluated before each pass and once more to exit; body and loop
  // strictly alternate, and the exit branch runs last, once.
  expect(started).toEqual(['prompt', 'loop', 'body', 'loop', 'body', 'loop', 'body', 'loop', 'result']);
  expect(outputs.result).toBe('📦 Final: draft!!!');
}, 15000);

test('loop: keyword break condition exits early with the latest body output', async () => {
  const engine = makeEngine();
  const { started, outputs } = track(engine);
  const { nodes, edges } = loopGraph({
    maxIterations: 5,
    breakCondition: { type: 'keyword', keywords: ['!!'] },
  });

  await runParallel(nodes, edges, engine);

  expect(started.filter(id => id === 'body')).toHaveLength(2);
  expect(outputs.result).toBe('📦 Final: draft!!');
}, 15000);

test('loop: a router inside the body is re-decided on every pass', async () => {
  const engine = makeEngine();
  const { started, outputs } = track(engine);

  // Pass 1: "draft" has no keyword -> default route appends "weather".
  // Pass 2: input now contains "weather" -> weather route appends "flight".
  const nodes = [
    makeNode('prompt', 'prompt', { text: 'draft' }),
    makeNode('loop', 'loop', { currentIteration: 0, maxIterations: 2 }),
    keywordRouter('router', { defaultRoute: 'default' }),
    makeNode('on-default', 'test-echo', { suffix: ' weather' }),
    makeNode('on-weather', 'test-echo', { suffix: ' flight' }),
    makeNode('result', 'result'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'loop' },
    { id: 'e2', source: 'loop', target: 'router', sourceHandle: 'continue' },
    { id: 'e3', source: 'router', target: 'on-default', sourceHandle: 'default' },
    { id: 'e4', source: 'router', target: 'on-weather', sourceHandle: 'route-weather' },
    { id: 'e5', source: 'on-default', target: 'loop' },
    { id: 'e6', source: 'on-weather', target: 'loop' },
    { id: 'e7', source: 'loop', target: 'result', sourceHandle: 'exit' },
  ];

  await runParallel(nodes, edges, engine);

  expect(started.filter(id => id === 'on-default')).toHaveLength(1);
  expect(started.filter(id => id === 'on-weather')).toHaveLength(1);
  expect(outputs.result).toBe('📦 Final: draft weather flight');
}, 15000);

test('loop: a continue branch that never returns runs once and the loop exits', async () => {
  const engine = makeEngine();
  const { started, logs } = track(engine);
  const { nodes, edges } = loopGraph({ maxIterations: 3 });

  await runParallel(nodes, edges.filter(e => e.id !== 'e3'), engine);

  expect(started.filter(id => id === 'body')).toHaveLength(1);
  expect(started).toContain('result');
  expect(logs.some(m => m.includes('connects back to the loop'))).toBe(true);
});

test("errorPolicy 'skip': a failed node does not wait for a decision", async () => {
  const engine = makeEngine({ errorPolicy: 'skip' });
  const { started, logs } = track(engine);
  let asked = false;
  engine.emitter.on('error-recovery:request', () => { asked = true; });

  const nodes = [
    makeNode('bad', 'agent', { mode: 'live', model: 'not-a-model' }),
    makeNode('result', 'result'),
  ];
  const edges = [{ id: 'e1', source: 'bad', target: 'result' }];

  const { stats } = await runParallel(nodes, edges, engine);

  expect(asked).toBe(false);
  expect(started).toContain('result');
  expect(logs.some(m => m.startsWith('❌'))).toBe(true);
  expect(stats.nodes.find(n => n.nodeId === 'bad')?.status).toBe('error');
});

test('error recovery: cancelling while the dialog is open ends the run', async () => {
  const engine = makeEngine();
  const { started } = track(engine);
  let cancelledEmitted = false;
  engine.emitter.on('execution:cancelled', () => { cancelledEmitted = true; });
  engine.emitter.on('error-recovery:request', () => {
    setTimeout(() => { engine.control.current = 'cancelled'; }, 50);
  });

  const nodes = [
    makeNode('bad', 'agent', { mode: 'live', model: 'not-a-model' }),
    makeNode('result', 'result'),
  ];
  const edges = [{ id: 'e1', source: 'bad', target: 'result' }];

  await runParallel(nodes, edges, engine);

  expect(cancelledEmitted).toBe(true);
  expect(started).not.toContain('result');
});

test('error recovery: retry re-executes the failed node', async () => {
  const engine = makeEngine();
  const { started, outputs } = track(engine);
  flakyFailuresLeft.flaky = 1;
  engine.emitter.on('error-recovery:request', () => {
    setTimeout(() => { engine.errorRecovery.current = 'retry'; }, 10);
  });

  const nodes = [
    makeNode('prompt', 'prompt', { text: 'hi' }),
    makeNode('flaky', 'test-flaky'),
    makeNode('result', 'result'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'flaky' },
    { id: 'e2', source: 'flaky', target: 'result' },
  ];

  await runParallel(nodes, edges, engine);

  expect(started.filter(id => id === 'flaky')).toHaveLength(2);
  expect(outputs.result).toContain('hi');
});

test('edges to missing nodes are ignored instead of crashing the run', async () => {
  const engine = makeEngine();
  const { started } = track(engine);

  const nodes = [makeNode('1', 'prompt', { text: 'hi' }), makeNode('2', 'result')];
  const edges = [
    { id: 'e1', source: '1', target: '2' },
    { id: 'e2', source: '1', target: 'gone' },
    { id: 'e3', source: 'gone', target: '2' },
  ];

  await expect(runParallel(nodes, edges, engine)).resolves.toBeDefined();
  expect(started).toEqual(['1', '2']);
});

test('human review: waits for the decision and passes edited content on', async () => {
  const engine = makeEngine();
  const { outputs } = track(engine);
  const requests: string[] = [];
  engine.emitter.on('review:request', e => {
    requests.push(e.request.reviewerLabel);
    setTimeout(() => {
      engine.reviewDecision!.current = { decision: 'approved', editedContent: 'edited by human' };
    }, 20);
  });

  const nodes = [
    makeNode('prompt', 'prompt', { text: 'original' }),
    makeNode('review', 'human-review', { reviewMode: 'edit-and-approve' }),
    makeNode('result', 'result'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'review' },
    { id: 'e2', source: 'review', target: 'result' },
  ];

  await runParallel(nodes, edges, engine);

  expect(requests).toEqual(['Reviewer']);
  expect(outputs.result).toContain('edited by human');
});

test('human review: multi-reviewer asks each reviewer until the rule is decided', async () => {
  const engine = makeEngine();
  const { started } = track(engine);
  const requests: string[] = [];
  engine.emitter.on('review:request', e => {
    requests.push(e.request.reviewerLabel);
    setTimeout(() => { engine.reviewDecision!.current = { decision: 'approved' }; }, 20);
  });

  const nodes = [
    makeNode('prompt', 'prompt', { text: 'original' }),
    makeNode('review', 'human-review', {
      reviewMode: 'approve-reject',
      multiReview: { enabled: true, reviewerCount: 3, approvalRule: { type: 'm-of-n', m: 2 } },
    }),
    makeNode('result', 'result'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'review' },
    { id: 'e2', source: 'review', target: 'result' },
  ];

  await runParallel(nodes, edges, engine);

  // 2-of-3 is settled after two approvals
  expect(requests).toEqual(['Reviewer 1', 'Reviewer 2']);
  expect(started).toContain('result');
});

test('human review: auto-approves when the run has no reviewer', async () => {
  const engine = makeEngine({ reviewDecision: undefined });
  const { outputs, logs } = track(engine);

  const nodes = [
    makeNode('prompt', 'prompt', { text: 'original' }),
    makeNode('review', 'human-review', { reviewMode: 'approve-reject' }),
    makeNode('result', 'result'),
  ];
  const edges = [
    { id: 'e1', source: 'prompt', target: 'review' },
    { id: 'e2', source: 'review', target: 'result' },
  ];

  await runParallel(nodes, edges, engine);

  expect(outputs.result).toContain('original');
  expect(logs.some(m => m.includes('auto-approved'))).toBe(true);
});
