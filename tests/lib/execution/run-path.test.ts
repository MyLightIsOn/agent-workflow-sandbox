import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Edge } from '@xyflow/react';
import '@/lib/execution/executors/index';
import { runParallel, type ExecutionEngine } from '@/lib/execution/parallel-runner';
import { runCompare } from '@/lib/execution/compare-runner';
import { ExecutionEventEmitter, createLogReducer } from '@/lib/execution/events';
import { JUDGE_MAX_TOKENS } from '@/lib/execution/judge';
import { registerNodeExecutor } from '@/lib/execution/node-executor';
import { registerProvider, unregisterProvider } from '@/lib/providers/registry';
import { syncEndpointProviders } from '@/lib/providers';
import type { CompletionParams, ModelProvider, StreamChunk } from '@/lib/providers/base';
import { buildMessages } from '@/lib/execution/executors/agent-executor';
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in';
import { runBatch } from '@/lib/batch/batch-runner';
import { matchColumns } from '@/lib/batch/columns';
import { lastScores } from '@/lib/score/from-stats';
import type { ModelCall, TypedNode } from '@/types';

// End-to-end checks of the path the Run button uses: runParallel with the real
// executors, a fake LLM provider, and the same log handling as the store.

type Engine = ExecutionEngine;

const makeEngine = (overrides?: Partial<Engine>): Engine => ({
  emitter: new ExecutionEventEmitter(),
  control: { current: 'running' },
  errorRecovery: { current: null },
  reviewDecision: { current: null },
  ...overrides,
});

const node = (id: string, type: string, data: Record<string, unknown> = {}): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);

const edge = (source: string, target: string, sourceHandle?: string): Edge =>
  ({ id: `${source}-${target}`, source, target, sourceHandle });

/** Collects what a run does, applying log events the way the console does. */
function track(engine: Engine) {
  const reducer = createLogReducer();
  const t = {
    started: [] as string[],
    errored: [] as string[],
    outputs: {} as Record<string, string>,
    logs: [] as string[],
  };
  engine.emitter.on('node:start', e => { t.started.push(e.nodeId); });
  engine.emitter.on('node:error', e => { t.errored.push(e.nodeId); });
  engine.emitter.on('node:complete', e => { t.outputs[e.nodeId] = e.output; });
  engine.emitter.on('log:append', e => { t.logs = reducer.append(t.logs, e.message, e.id); });
  engine.emitter.on('log:update', e => { t.logs = reducer.update(t.logs, e.id, e.message); });
  return t;
}

// --- Fake provider -------------------------------------------------------

const calls: CompletionParams[] = [];
/** Per-model behaviour: reply text, optional delay, optional failure */
const behaviour: Record<string, { reply?: string; delayMs?: number; fail?: string; hang?: boolean }> = {};

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('aborted')); });
});

const fakeProvider: ModelProvider = {
  name: 'fake',
  models: [],
  supportsStreaming: true,
  async complete(params) {
    calls.push(params);
    const b = behaviour[params.model] ?? {};
    if (b.hang) await wait(60_000, params.signal);
    if (b.delayMs) await wait(b.delayMs, params.signal);
    if (b.fail) throw new Error(b.fail);
    return {
      content: b.reply ?? `reply from ${params.model}`,
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      model: params.model,
    };
  },
  stream(params) {
    calls.push(params);
    const b = behaviour[params.model] ?? {};
    const words = (b.reply ?? `reply from ${params.model}`).split(' ');
    async function* generate(): AsyncGenerator<StreamChunk> {
      for (const [i, word] of words.entries()) {
        await wait(b.delayMs ?? 1, params.signal);
        yield { delta: (i ? ' ' : '') + word, done: false };
      }
      yield { delta: '', done: true, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } };
    }
    return generate();
  },
  async validateApiKey() { return true; },
  // Like a real provider meeting a model id it has no price for
  calculateCost() { throw new Error('Unknown model'); },
};
registerProvider(fakeProvider);

const liveAgent = (id: string, model: string, data: Record<string, unknown> = {}) =>
  node(id, 'agent', { mode: 'live', model: `fake/${model}`, prompt: 'Do the thing', ...data });

beforeEach(() => {
  calls.length = 0;
  for (const key of Object.keys(behaviour)) delete behaviour[key];
  // getApiKey reads localStorage in the browser
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', { getItem: () => 'test-key', setItem: () => {}, removeItem: () => {} });
});

// --- Console output ------------------------------------------------------

describe('console output', () => {
  it('shows a non-streaming agent reply in place of "Waiting for response"', async () => {
    const engine = makeEngine();
    const t = track(engine);
    behaviour.plain = { reply: 'the final answer' };

    await runParallel([liveAgent('a', 'plain')], [], engine);

    const line = t.logs.find(l => l.includes('🤖 a'))!;
    expect(line).toContain('the final answer');
    expect(line).not.toContain('Waiting for response');
    expect(t.outputs.a).toBe('the final answer');
  });

  it('a model with no known price still succeeds, at zero cost', async () => {
    const engine = makeEngine();
    const t = track(engine);

    const { stats } = await runParallel([liveAgent('a', 'unpriced')], [], engine);

    expect(t.errored).toEqual([]);
    expect(stats.nodes[0]).toMatchObject({ status: 'completed', costUsd: 0, promptTokens: 10 });
  });

  it('keeps each agent on its own line when two stream at the same time', async () => {
    const engine = makeEngine();
    const t = track(engine);
    behaviour.one = { reply: 'alpha alpha alpha alpha', delayMs: 3 };
    behaviour.two = { reply: 'beta beta beta beta', delayMs: 2 };

    await runParallel(
      [liveAgent('first', 'one', { streaming: true }), liveAgent('second', 'two', { streaming: true })],
      [],
      engine,
    );

    const first = t.logs.find(l => l.includes('🤖 first'))!;
    const second = t.logs.find(l => l.includes('🤖 second'))!;
    expect(first).toContain('alpha alpha alpha alpha');
    expect(first).not.toContain('beta');
    expect(second).toContain('beta beta beta beta');
    expect(second).not.toContain('alpha');
    expect(first).not.toContain('▌');
    expect(second).not.toContain('▌');
  });
});

// --- Prompt building -----------------------------------------------------

describe('agent prompt', () => {
  it('replaces {{input}} with the upstream output and sends no separate context', () => {
    const messages = buildMessages({ prompt: 'Summarise: {{input}} — briefly. Again: {{ input }}' }, ['A', 'B']);
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toBe('Summarise: A\n\n---\n\nB — briefly. Again: A\n\n---\n\nB');
  });

  it('sends upstream output as context when the prompt has no placeholder', () => {
    const messages = buildMessages({ prompt: 'Summarise the above' }, ['A']);
    expect(messages.map(m => m.content)).toEqual(['Context:\n\nA', 'Summarise the above']);
  });

  it('leaves `$` sequences in the input untouched', () => {
    const messages = buildMessages({ prompt: 'Price: {{input}}' }, ["$& and $1 and $'"]);
    expect(messages[0].content).toBe("Price: $& and $1 and $'");
  });

  it('a live agent receives the substituted prompt', async () => {
    const engine = makeEngine();
    await runParallel(
      [node('p', 'prompt', { text: 'quantum computing' }), liveAgent('a', 'm', { prompt: 'Research {{input}} now' })],
      [edge('p', 'a')],
      engine,
    );
    expect(calls[0].messages).toEqual([{ role: 'user', content: 'Research quantum computing now' }]);
  });
});

// --- Memory --------------------------------------------------------------

describe('memory', () => {
  it('an agent writes its output to its write key and a later agent reads it', async () => {
    const engine = makeEngine();
    behaviour.writer = { reply: 'the plan is X' };

    const { memory, auditLog } = await runParallel(
      [
        liveAgent('writer', 'writer', { memoryWrite: 'plan' }),
        liveAgent('reader', 'reader', { memoryRead: ['plan', 'missing'] }),
      ],
      [edge('writer', 'reader')],
      engine,
    );

    expect(memory.get('plan')).toBe('the plan is X');
    expect(auditLog.getEntries().some(e => e.type === 'memory-write' && e.nodeId === 'writer')).toBe(true);
    const readerMessages = calls.find(c => c.model === 'reader')!.messages.map(m => m.content);
    expect(readerMessages[0]).toBe('Memory:\n\nplan: the plan is X');
  });

  it('a Memory node in read mode outputs stored values', async () => {
    const engine = makeEngine();
    const t = track(engine);

    await runParallel(
      [
        node('p', 'prompt', { text: 'remember me' }),
        node('store', 'memory', { name: 'note', scope: 'workflow', keys: [] }),
        node('recall', 'memory', { name: 'recall', scope: 'workflow', mode: 'read', keys: ['note'] }),
        node('out', 'result'),
      ],
      [edge('p', 'store'), edge('store', 'recall'), edge('recall', 'out')],
      engine,
    );

    expect(t.outputs.recall).toBe('remember me');
    expect(t.outputs.out).toContain('remember me');
  });
});

// --- Cancel --------------------------------------------------------------

describe('cancel', () => {
  it('aborts an LLM call in flight instead of waiting for it', async () => {
    const engine = makeEngine();
    const t = track(engine);
    behaviour.slow = { hang: true };

    const running = runParallel(
      [liveAgent('a', 'slow'), node('out', 'result')],
      [edge('a', 'out')],
      engine,
    );
    await wait(30);
    expect(calls[0].signal?.aborted).toBe(false);

    const cancelledAt = Date.now();
    engine.control.current = 'cancelled';
    await running;

    expect(Date.now() - cancelledAt).toBeLessThan(1000);
    expect(calls[0].signal?.aborted).toBe(true);
    expect(t.started).toEqual(['a']);
  });

  it('stops a stream part-way through', async () => {
    const engine = makeEngine();
    const t = track(engine);
    behaviour.long = { reply: Array(200).fill('word').join(' '), delayMs: 10 };

    const running = runParallel([liveAgent('a', 'long', { streaming: true })], [], engine);
    await wait(60);
    engine.control.current = 'cancelled';
    await running;

    expect(t.outputs.a).toBeUndefined();
    expect(calls[0].signal?.aborted).toBe(true);
  });
});

// --- Graph validation ----------------------------------------------------

describe('graph validation', () => {
  it('ignores edges that point at nodes which do not exist', async () => {
    const engine = makeEngine();
    const t = track(engine);

    await runParallel(
      [node('p', 'prompt', { text: 'hi' }), node('out', 'result')],
      [edge('p', 'out'), edge('p', 'ghost'), edge('ghost', 'out')],
      engine,
    );

    expect(t.outputs.out).toContain('hi');
    expect(t.logs.some(l => l.includes('missing nodes'))).toBe(true);
  });

  it('refuses to run a graph with a non-loop cycle and marks every node in it', async () => {
    const engine = makeEngine();
    const t = track(engine);

    const { stats } = await runParallel(
      [node('p', 'prompt', { text: 'hi' }), node('a', 'result'), node('b', 'result'), node('c', 'result')],
      [edge('p', 'a'), edge('a', 'b'), edge('b', 'c'), edge('c', 'a')],
      engine,
    );

    expect(t.started).toEqual([]);
    expect(t.errored.sort()).toEqual(['a', 'b', 'c']);
    expect(t.logs.some(l => l.includes('form a cycle'))).toBe(true);
    expect(stats.nodes.filter(n => n.status === 'error')).toHaveLength(3);
  });
});

// --- Error recovery ------------------------------------------------------

describe('error recovery', () => {
  it('retry runs the failed node again and the run carries on', async () => {
    let attempts = 0;
    registerNodeExecutor({
      type: 'test-fails-once',
      async execute() {
        attempts++;
        if (attempts === 1) throw new Error('first attempt fails');
        return { output: 'recovered' };
      },
    });

    const engine = makeEngine();
    const t = track(engine);
    engine.emitter.on('error-recovery:request', () => { engine.errorRecovery.current = 'retry'; });

    const { stats } = await runParallel(
      [node('flaky', 'test-fails-once'), node('out', 'result')],
      [edge('flaky', 'out')],
      engine,
    );

    expect(attempts).toBe(2);
    expect(t.outputs.out).toContain('recovered');
    expect(stats.nodes.filter(n => n.nodeId === 'flaky').map(n => n.status)).toEqual(['error', 'completed']);
  });
});

// --- Compare mode --------------------------------------------------------

describe('compare mode', () => {
  it('a failing provider does not hold up the others, and each column keeps its own log', async () => {
    behaviour.good = { reply: 'good answer' };
    behaviour.bad = { fail: 'model exploded' };

    let columns: string[][] = [[], []];
    const setCompareLogs = (updater: string[][] | ((prev: string[][]) => string[][])) => {
      columns = typeof updater === 'function' ? updater(columns) : updater;
    };

    const lanes = await runCompare(
      [
        { model: 'fake/good', displayName: 'Good', isLocked: false },
        { model: 'fake/bad', displayName: 'Bad', isLocked: false },
      ],
      [node('p', 'prompt', { text: 'q' }), node('a', 'agent', { mode: 'live', prompt: 'answer' }), node('out', 'result')],
      [edge('p', 'a'), edge('a', 'out')],
      setCompareLogs,
      [{ current: 'running' }, { current: 'running' }],
    );

    expect(columns[0].some(l => l.includes('good answer'))).toBe(true);
    expect(columns[0].some(l => l.includes('Waiting for response'))).toBe(false);
    expect(columns[1].some(l => l.includes('model exploded'))).toBe(true);
    expect(columns[1].at(-1)).toContain('Done');
    expect(lanes[0].stats.nodes.every(n => n.status === 'completed')).toBe(true);
    expect(lanes[1].stats.nodes.find(n => n.nodeId === 'a')?.status).toBe('error');
  });
});

// --- Built-in templates --------------------------------------------------

// Mock mode with canned tools: no network, no keys. The LLM Judge Router's
// judge is in mock mode as shipped, so it needs no stand-in
const mockable = (nodes: TypedNode[]) => nodes.map(n => {
  if (n.type === 'agent') return { ...n, data: { ...n.data, mode: 'mock' } } as TypedNode;
  if (n.type === 'tool') return { ...n, type: 'test-tool' } as unknown as TypedNode;
  if (n.type === 'document') return { ...n, data: { ...n.data, content: 'Some document text. More text.' } } as TypedNode;
  return n;
});

registerNodeExecutor({
  type: 'test-tool',
  async execute({ inputs }) { return { output: `tool(${inputs.join('|').slice(0, 20)})` }; },
});

describe('built-in templates', () => {
  it.each(BUILT_IN_TEMPLATES.map(t => [t.name, t] as const))('%s runs to completion in mock mode', async (_name, template) => {
    const { nodes, edges } = template.buildWorkflow();
    const engine = makeEngine({ errorPolicy: 'skip', reviewDecision: undefined });
    const t = track(engine);
    const branchEdges: Array<{ animated: boolean; stroke?: string }> = [];
    engine.emitter.on('edge:style', e => {
      for (const u of e.updates) branchEdges.push({ animated: u.animated, stroke: (u.style as { stroke?: string }).stroke });
    });

    const { stats } = await runParallel(mockable(nodes), edges, engine);

    // A branch that was taken is solid green; only the viewport animates edges (flowing-edges.ts)
    expect(branchEdges.filter(u => u.animated)).toEqual([]);
    if (nodes.some(n => n.type === 'router' || n.type === 'loop')) {
      expect(branchEdges.some(u => u.stroke === '#4ade9b')).toBe(true);
    }

    expect(t.errored).toEqual([]);
    expect(t.logs.at(-1)).toContain('Done');
    expect(stats.nodes.every(n => n.status === 'completed')).toBe(true);

    // At least one Result node is reached
    const results = nodes.filter(n => n.type === 'result').map(n => n.id);
    expect(results.some(id => t.outputs[id] !== undefined)).toBe(true);

    // A router runs exactly one of its branches
    for (const router of nodes.filter(n => n.type === 'router')) {
      const targets = edges.filter(e => e.source === router.id).map(e => e.target);
      expect(targets.filter(id => t.started.includes(id))).toHaveLength(1);
    }

    // A loop runs its body once per iteration
    for (const loop of nodes.filter(n => n.type === 'loop')) {
      const max = (loop.data as { maxIterations: number }).maxIterations;
      const body = edges.filter(e => e.source === loop.id && e.sourceHandle === 'continue').map(e => e.target);
      for (const id of body) {
        const runs = t.started.filter(s => s === id).length;
        expect(runs).toBeGreaterThanOrEqual(1);
        expect(runs).toBeLessThanOrEqual(max);
      }
    }
  });
});

// --- Mock replies and the audit trail ------------------------------------

const loopWorkflow = (agentData: Record<string, unknown>) => ({
  nodes: [
    node('p', 'prompt', { text: 'draft' }),
    node('loop', 'loop', {
      maxIterations: 5,
      breakCondition: { type: 'keyword', keywords: ['APPROVED'], caseSensitive: true },
    }),
    node('body', 'agent', { mode: 'mock', prompt: 'Improve it. End with APPROVED when done.', ...agentData }),
    node('out', 'result'),
  ],
  edges: [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 'loop'), edge('loop', 'out', 'exit')],
});

describe('scripted mock replies', () => {
  it('a mock agent in a loop gives its next scripted reply on each pass', async () => {
    const engine = makeEngine();
    const t = track(engine);
    const { nodes, edges } = loopWorkflow({ mockResponses: ['needs work', 'better', 'done. APPROVED'] });

    await runParallel(nodes, edges, engine);

    expect(t.started.filter(id => id === 'body')).toHaveLength(3);
    expect(t.outputs.out).toContain('done. APPROVED');
    expect(t.logs.some(l => l.includes('Exiting after 3 iterations (break condition met)'))).toBe(true);
  });

  it('the Refine Loop template runs more than one pass in mock mode and stops on its keyword', async () => {
    const engine = makeEngine();
    const t = track(engine);
    const { nodes, edges } = BUILT_IN_TEMPLATES.find(tpl => tpl.id === 'refine-loop')!.buildWorkflow();

    await runParallel(nodes, edges, engine);

    const refiner = nodes.find(n => n.type === 'agent')!.id;
    expect(t.started.filter(id => id === refiner)).toHaveLength(2);
    expect(t.logs.some(l => l.includes('Exiting after 2 iterations (break condition met)'))).toBe(true);
  });
});

describe('audit trail', () => {
  it('records a router decision', async () => {
    const router = node('router', 'router', {
      strategy: 'keyword',
      routes: [
        { id: 'r-bug', label: 'Bug', condition: { type: 'keyword', keywords: ['crash'], matchMode: 'any' } },
        { id: 'r-other', label: 'Other', condition: { type: 'keyword', keywords: ['hello'], matchMode: 'any' } },
      ],
    });
    const { auditLog } = await runParallel(
      [node('p', 'prompt', { text: 'the app will crash' }), router],
      [edge('p', 'router')],
      makeEngine(),
    );

    const entries = auditLog.getEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      nodeId: 'router',
      nodeName: 'router',
      type: 'router-decision',
      beforeContent: 'the app will crash',
      metadata: { strategy: 'keyword', route: 'Bug', routeId: 'r-bug' },
    });
  });

  it('records the default route, and the judge model and reply for an LLM judge', async () => {
    behaviour.judge = { reply: 'none' };
    const cost = vi.spyOn(fakeProvider, 'calculateCost').mockReturnValue(0);
    try {
      const router = node('router', 'router', {
        strategy: 'llm-judge',
        judgeModel: 'fake/judge',
        defaultRoute: true,
        routes: [{ id: 'r1', label: 'Urgent', condition: { type: 'llm-judge', judgePrompt: 'Urgent?' } }],
      });
      const { auditLog } = await runParallel(
        [node('p', 'prompt', { text: 'hello' }), router],
        [edge('p', 'router')],
        makeEngine(),
      );

      expect(auditLog.getEntries()[0].metadata).toMatchObject({
        strategy: 'llm-judge',
        route: 'Default',
        routeId: 'default',
        judgeModel: 'fake/judge',
        judgeDecision: 'none',
      });
    } finally {
      cost.mockRestore();
    }
  });
});

// --- Run stats -----------------------------------------------------------

describe('run stats', () => {
  it('times each node on its own and reports elapsed time as the total', async () => {
    behaviour.fast = { delayMs: 10 };
    behaviour.slow = { delayMs: 250 };

    const startedAt = Date.now();
    const { stats } = await runParallel(
      [liveAgent('fast', 'fast', { streaming: false }), liveAgent('slow', 'slow', { streaming: false })],
      [],
      makeEngine(),
    );
    const elapsed = Date.now() - startedAt;

    const latency = (id: string) => stats.nodes.find(n => n.nodeId === id)!.latencyMs;
    expect(latency('slow')).toBeGreaterThanOrEqual(240);
    expect(latency('fast')).toBeLessThan(150);
    // Wall-clock time, not the sum of two nodes that ran side by side
    expect(stats.totalLatencyMs).toBeGreaterThanOrEqual(latency('slow'));
    expect(stats.totalLatencyMs).toBeLessThanOrEqual(elapsed);
  });

  it('counts an LLM judge router call in the router row and the run total', async () => {
    const cost = vi.spyOn(fakeProvider, 'calculateCost').mockReturnValue(0.002);
    behaviour.judge = { reply: 'none' };
    try {
      const router = node('router', 'router', {
        strategy: 'llm-judge',
        judgeModel: 'fake/judge',
        defaultRoute: true,
        routes: [
          { id: 'r1', label: 'Urgent', condition: { type: 'llm-judge', judgePrompt: 'Is it urgent?' } },
          { id: 'r2', label: 'Billing', condition: { type: 'llm-judge', judgePrompt: 'Is it billing?' } },
        ],
      });
      const { stats } = await runParallel(
        [node('p', 'prompt', { text: 'hello' }), router],
        [edge('p', 'router')],
        makeEngine(),
      );

      // The judge was asked about both routes
      expect(stats.nodes.find(n => n.nodeId === 'router')).toMatchObject({
        promptTokens: 20,
        completionTokens: 10,
      });
      expect(stats.totalTokens).toBe(30);
      expect(stats.totalCostUsd).toBeCloseTo(0.004);
    } finally {
      cost.mockRestore();
    }
  });

  it('counts an LLM judge break condition on every pass of a loop', async () => {
    const cost = vi.spyOn(fakeProvider, 'calculateCost').mockReturnValue(0.001);
    behaviour.judge = { reply: 'CONTINUE' };
    try {
      const loop = node('loop', 'loop', {
        maxIterations: 2,
        breakCondition: { type: 'llm-judge', prompt: 'Good enough?', provider: 'fake', model: 'judge' },
      });
      const { stats } = await runParallel(
        [node('p', 'prompt', { text: 'draft' }), loop, node('body', 'agent', { mode: 'mock', prompt: 'refine' })],
        [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 'loop')],
        makeEngine(),
      );

      // Judged before pass 1 and pass 2; the third visit stops on max iterations
      const loopRows = stats.nodes.filter(n => n.nodeId === 'loop');
      expect(loopRows.map(n => n.promptTokens)).toEqual([10, 10, 0]);
      expect(stats.totalCostUsd).toBeCloseTo(0.002);
    } finally {
      cost.mockRestore();
    }
  });
});

// --- Closing line, waiting time, retry after a fix ------------------------

describe('end of run', () => {
  registerNodeExecutor({
    type: 'test-always-fails',
    async execute() { throw new Error('boom'); },
  });
  registerNodeExecutor({
    type: 'test-costs-money',
    async execute(input) {
      return {
        output: 'paid for',
        dataPatch: { tokenData: { [input.nodeId]: { promptTokens: 100, completionTokens: 50, costUsd: 0.0025 } } },
      };
    },
  });

  it('a free run ends with a plain "Done"', async () => {
    const engine = makeEngine();
    const t = track(engine);
    await runParallel([node('in', 'prompt', { text: 'hi' }), node('out', 'result')], [edge('in', 'out')], engine);
    expect(t.logs.at(-1)).toBe('✅ Done.');
  });

  it('a run that cost something ends with the total', async () => {
    const engine = makeEngine();
    const t = track(engine);
    await runParallel([node('paid', 'test-costs-money'), node('out', 'result')], [edge('paid', 'out')], engine);
    expect(t.logs.at(-1)).toBe('✅ Done. Total cost: $0.002500');
  });

  it('a run with a skipped error does not end with a success line', async () => {
    const engine = makeEngine();
    const t = track(engine);
    engine.emitter.on('error-recovery:request', () => { engine.errorRecovery.current = 'skip'; });

    await runParallel([node('bad', 'test-always-fails'), node('out', 'result')], [edge('bad', 'out')], engine);

    expect(t.logs.at(-1)).toBe('⚠️ Done with 1 skipped error.');
    expect(t.logs).toContain('⚠️ Result: nothing reached this node.');
  });

  it('marks a Result that received nothing as empty, and one that received text as not', async () => {
    const patchesFor = async (nodes: TypedNode[], edges: Edge[]) => {
      const engine = makeEngine();
      const seen: Record<string, unknown>[] = [];
      engine.emitter.on('node:data', e => { if (e.nodeId === 'out') seen.push(e.patch); });
      engine.emitter.on('error-recovery:request', () => { engine.errorRecovery.current = 'skip'; });
      await runParallel(nodes, edges, engine);
      return seen.at(-1);
    };

    expect(await patchesFor([node('bad', 'test-always-fails'), node('out', 'result')], [edge('bad', 'out')]))
      .toEqual({ preview: '', empty: true });
    expect(await patchesFor([node('in', 'prompt', { text: 'hi' }), node('out', 'result')], [edge('in', 'out')]))
      .toEqual({ preview: 'hi', empty: false });
  });

  it('reports the time spent at the error prompt separately', async () => {
    const engine = makeEngine();
    engine.emitter.on('error-recovery:request', () => {
      setTimeout(() => { engine.errorRecovery.current = 'skip'; }, 250);
    });

    const { stats } = await runParallel([node('bad', 'test-always-fails')], [], engine);

    expect(stats.waitingMs).toBeGreaterThanOrEqual(200);
    expect(stats.waitingMs).toBeLessThanOrEqual(stats.totalLatencyMs);
  });

  it('retry uses the node as it is now, so a fix made at the error prompt counts', async () => {
    const nodes = [node('doc', 'document', { content: '' }), node('out', 'result')];
    const fixed = node('doc', 'document', { content: 'uploaded text', fileName: 'notes.txt' });
    const engine = makeEngine({ getNode: (id) => (id === 'doc' ? fixed : undefined) });
    const t = track(engine);
    const errors: string[] = [];
    engine.emitter.on('error-recovery:request', (e) => {
      errors.push(e.message);
      engine.errorRecovery.current = 'retry';
    });

    await runParallel(nodes, [edge('doc', 'out')], engine);

    expect(errors).toEqual(['No file uploaded. Add a file in the properties panel, then retry.']);
    expect(t.outputs.out).toBe('📦 Final: uploaded text');
  });

  it('the console shows the start of a long final output, and the Result keeps all of it', async () => {
    const engine = makeEngine();
    const t = track(engine);
    const long = 'word '.repeat(400).trim();

    await runParallel([node('in', 'prompt', { text: long }), node('out', 'result')], [edge('in', 'out')], engine);

    const line = t.logs.find(l => l.startsWith('📦 Final:'))!;
    expect(line.length).toBeLessThan(420);
    expect(line).toContain('(1,999 characters; full text in the Result node)');
    expect(t.outputs.out).toBe(`📦 Final: ${long}`);
  });
});

describe('loop exit', () => {
  const patches = (engine: Engine, nodeId: string) => {
    const seen: Record<string, unknown>[] = [];
    engine.emitter.on('node:data', e => { if (e.nodeId === nodeId) seen.push(e.patch); });
    return seen;
  };

  it('says the loop ran out of iterations when the break condition never matched', async () => {
    const engine = makeEngine();
    const { nodes, edges } = loopWorkflow({ mockResponses: ['needs work'] });
    const loopId = nodes.find(n => n.type === 'loop')!.id;
    const seen = patches(engine, loopId);

    await runParallel(nodes, edges, engine);

    expect(seen.at(-1)).toMatchObject({ executedExit: true, exitReason: 'max-iterations' });
  });

  it('says the break condition was met, and keeps the stop word out of the result', async () => {
    const engine = makeEngine();
    const t = track(engine);
    const { nodes, edges } = BUILT_IN_TEMPLATES.find(tpl => tpl.id === 'refine-loop')!.buildWorkflow();
    const loopId = nodes.find(n => n.type === 'loop')!.id;
    const resultId = nodes.find(n => n.type === 'result')!.id;
    const seen = patches(engine, loopId);

    await runParallel(nodes, edges, engine);

    expect(seen.at(-1)).toMatchObject({ executedExit: true, exitReason: 'break-condition' });
    expect(t.outputs[resultId]).toContain('(Mock draft 2.)');
    expect(t.outputs[resultId]).not.toContain('APPROVED');
  });

  it('leaves the loop body highlighted after the loop exits', async () => {
    const engine = makeEngine();
    const styles: Record<string, { stroke?: string }> = {};
    engine.emitter.on('edge:style', e => {
      for (const u of e.updates) styles[u.edgeId] = u.style as { stroke?: string };
    });
    const { nodes, edges } = BUILT_IN_TEMPLATES.find(tpl => tpl.id === 'refine-loop')!.buildWorkflow();

    await runParallel(nodes, edges, engine);

    const loopId = nodes.find(n => n.type === 'loop')!.id;
    const green = '#4ade9b';
    const continueEdge = edges.find(e => e.source === loopId && e.sourceHandle === 'continue')!;
    const backEdge = edges.find(e => e.target === loopId && e.source !== nodes[0].id)!;
    const exitEdge = edges.find(e => e.source === loopId && e.sourceHandle === 'exit')!;
    expect(styles[continueEdge.id].stroke).toBe(green);
    expect(styles[backEdge.id].stroke).toBe(green);
    expect(styles[exitEdge.id].stroke).toBe(green);
  });

  it('turns an edge green only once the node it leaves has run', async () => {
    const engine = makeEngine();
    const completed = new Set<string>();
    const early: string[] = [];
    const green = new Set<string>();
    engine.emitter.on('node:complete', e => { completed.add(e.nodeId); });
    engine.emitter.on('edge:style', e => {
      for (const u of e.updates) {
        if ((u.style as { stroke?: string }).stroke !== '#4ade9b') continue;
        green.add(u.edgeId);
        const source = u.edgeId.split('-')[0];
        if (!completed.has(source)) early.push(u.edgeId);
      }
    });
    const nodes = [
      node('in', 'prompt', { text: 'urgent please' }),
      node('route', 'router', {
        strategy: 'keyword',
        routes: [{ id: 'r1', label: 'Urgent', condition: { type: 'keyword', keywords: ['urgent'], matchMode: 'contains' } }],
        defaultRoute: 'r2',
      }),
      node('reply', 'agent', { mode: 'mock', model: 'fake/model', prompt: 'Reply' }),
      node('other', 'agent', { mode: 'mock', model: 'fake/model', prompt: 'Reply' }),
      node('out', 'result'),
      node('unused', 'result'),
    ];
    const edges = [edge('in', 'route'), edge('route', 'reply', 'r1'), edge('route', 'other', 'r2'), edge('reply', 'out'), edge('other', 'unused')];

    await runParallel(nodes, edges, engine);

    expect(early).toEqual([]);
    expect([...green].sort()).toEqual(['in-route', 'reply-out', 'route-reply']);
  });
});

// --- LLM judges in mock mode ----------------------------------------------

describe('LLM judges in mock mode', () => {
  const judgeRouter = (data: Record<string, unknown>) => ({
    nodes: [
      node('in', 'prompt', { text: 'my account was hacked' }),
      node('route', 'router', {
        strategy: 'llm-judge',
        judgeModel: 'fake/judge',
        routes: [
          { id: 'r1', label: 'Urgent', condition: { type: 'llm-judge', judgePrompt: 'Urgent?' } },
          { id: 'r2', label: 'Billing', condition: { type: 'llm-judge', judgePrompt: 'Billing?' } },
        ],
        ...data,
      }),
      node('urgent', 'result'),
      node('billing', 'result'),
      node('other', 'result'),
    ],
    edges: [edge('in', 'route'), edge('route', 'urgent', 'r1'), edge('route', 'billing', 'r2'), edge('route', 'other', 'default')],
  });

  it('a mock router judge calls no model and takes the first route', async () => {
    const engine = makeEngine();
    const t = track(engine);
    const { nodes, edges } = judgeRouter({ judgeMode: 'mock' });

    const { stats } = await runParallel(nodes, edges, engine);

    expect(calls).toHaveLength(0);
    expect(t.started).toContain('urgent');
    expect(t.started).not.toContain('billing');
    expect(t.logs).toContain('🔀 route: Routed to "Urgent" [MOCK judge: no model call]');
    expect(stats.totalCostUsd).toBe(0);
    expect(t.logs.at(-1)).toBe('✅ Done.');
  });

  it('takes the route chosen for mock runs, including the default route', async () => {
    const chosen = makeEngine();
    const t1 = track(chosen);
    const a = judgeRouter({ judgeMode: 'mock', mockRoute: 'r2' });
    await runParallel(a.nodes, a.edges, chosen);
    expect(t1.started).toContain('billing');

    const fallback = makeEngine();
    const t2 = track(fallback);
    const b = judgeRouter({ judgeMode: 'mock', mockRoute: 'default', defaultRoute: 'default' });
    await runParallel(b.nodes, b.edges, fallback);
    expect(t2.started).toContain('other');
    expect(calls).toHaveLength(0);
  });

  it('a judge saved without a mode still calls its model', async () => {
    behaviour.judge = { reply: 'Urgent' };
    // The fake judge model has no price
    const cost = vi.spyOn(fakeProvider, 'calculateCost').mockReturnValue(0);
    try {
      const { nodes, edges } = judgeRouter({});
      await runParallel(nodes, edges, makeEngine());
      expect(calls.map(c => c.model)).toEqual(['judge']);
    } finally {
      cost.mockRestore();
    }
  });

  it('a mock loop judge calls no model and runs the loop to its limit', async () => {
    const engine = makeEngine();
    const t = track(engine);
    const nodes = [
      node('p', 'prompt', { text: 'draft' }),
      node('loop', 'loop', {
        maxIterations: 3,
        breakCondition: { type: 'llm-judge', prompt: 'Good enough?', provider: 'fake', model: 'judge', mode: 'mock' },
      }),
      node('body', 'agent', { mode: 'mock', prompt: 'Improve it' }),
      node('out', 'result'),
    ];
    const edges = [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 'loop'), edge('loop', 'out', 'exit')];

    await runParallel(nodes, edges, engine);

    expect(calls).toHaveLength(0);
    expect(t.started.filter(id => id === 'body')).toHaveLength(3);
    expect(t.logs.some(l => l.includes('Iteration 1 of 3 - Continuing [MOCK judge: no model call]'))).toBe(true);
    expect(t.logs.some(l => l.includes('reached max iterations (3)'))).toBe(true);
  });

  it('the LLM Judge Router template makes no model call as shipped', async () => {
    const engine = makeEngine();
    const { nodes, edges } = BUILT_IN_TEMPLATES.find(tpl => tpl.id === 'llm-judge-router')!.buildWorkflow('fake/judge');
    await runParallel(nodes, edges, engine);
    expect(calls).toHaveLength(0);
  });
});

// --- Nodes left without input after a skip --------------------------------

describe('after a failed node is skipped', () => {
  registerNodeExecutor({
    type: 'test-fails',
    async execute() { throw new Error('boom'); },
  });

  it('does not run a node that is left with nothing to read', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);
    const nodes = [
      node('broken', 'test-fails'),
      node('agent', 'agent', { mode: 'mock', prompt: 'Summarise' }),
      node('next', 'agent', { mode: 'mock', prompt: 'Translate' }),
      node('out', 'result'),
    ];
    const edges = [edge('broken', 'agent'), edge('agent', 'next'), edge('next', 'out')];

    const { stats } = await runParallel(nodes, edges, engine);

    expect(t.started).toEqual(['broken', 'out']);
    expect(t.logs).toContain('⏭️ agent not run: nothing reached it.');
    expect(t.logs).toContain('⏭️ next not run: nothing reached it.');
    expect(t.logs).toContain('⚠️ Result: nothing reached this node.');
    expect(stats.nodes.map(n => n.nodeId)).toEqual(['broken', 'out']);
    expect(t.logs.at(-1)).toBe('⚠️ Done with 1 skipped error.');
  });

  it('still runs a node that has another input', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);
    const nodes = [
      node('broken', 'test-fails'),
      node('p', 'prompt', { text: 'hello' }),
      node('agent', 'agent', { mode: 'mock', prompt: 'Summarise' }),
      node('out', 'result'),
    ];
    const edges = [edge('broken', 'agent'), edge('p', 'agent'), edge('agent', 'out')];

    await runParallel(nodes, edges, engine);

    expect(t.started).toContain('agent');
    expect(t.logs.some(l => l.includes('not run'))).toBe(false);
  });
});

// --- Mock scripts in the built-in templates -----------------------------------

describe('built-in template mock replies', () => {
  const agents = BUILT_IN_TEMPLATES.flatMap(template =>
    template.buildWorkflow('fake/writer').nodes
      .filter(n => n.type === 'agent')
      .map(n => ({ template, data: n.data as { name: string; mockResponses?: string[] } })));

  it('every agent has a scripted reply', () => {
    for (const { template, data } of agents) {
      expect(data.mockResponses?.length, `${template.name} / ${data.name}`).toBeGreaterThan(0);
    }
  });

  it('the code templates script a program that runs', () => {
    const writers = agents.filter(a => ['Code Writer', 'Code Generator'].includes(a.data.name));
    expect(writers).toHaveLength(2);
    for (const { data } of writers) {
      const printed: string[] = [];
      new Function('console', data.mockResponses![0])({ log: (...args: unknown[]) => printed.push(args.join(' ')) });
      expect(printed.length, data.name).toBeGreaterThan(0);
    }
    const fibonacci = writers.find(w => w.data.name === 'Code Writer')!.data.mockResponses![0];
    const out: string[] = [];
    new Function('console', fibonacci)({ log: (...args: unknown[]) => out.push(args.join(' ')) });
    expect(out[1]).toBe('0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377');
  });
});

// --- System prompt ------------------------------------------------------------

describe('system prompt', () => {
  it('puts the system prompt first, as the system message', () => {
    const messages = buildMessages({ prompt: 'Summarise', systemPrompt: '  You are terse.  ' }, ['A']);
    expect(messages).toEqual([
      { role: 'system', content: 'You are terse.' },
      { role: 'user', content: 'Context:\n\nA' },
      { role: 'user', content: 'Summarise' },
    ]);
  });

  it('sends no system message for an empty system prompt', () => {
    expect(buildMessages({ prompt: 'Summarise', systemPrompt: '   ' }, []).map(m => m.role)).toEqual(['user']);
  });
});

// --- What each model call was given -----------------------------------------

describe('model calls', () => {
  const record = (engine: Engine) => {
    const recorded: ModelCall[] = [];
    engine.emitter.on('model:call', e => { recorded.push(e.call); });
    return recorded;
  };

  it('records a live agent call exactly as it is sent', async () => {
    const engine = makeEngine();
    const recorded = record(engine);
    const nodes = [
      node('p', 'prompt', { text: 'the facts' }),
      node('a', 'agent', { mode: 'live', model: 'fake/writer', prompt: 'Summarise', systemPrompt: 'Be brief.', temperature: 0.2, maxTokens: 300 }),
    ];

    await runParallel(nodes, [edge('p', 'a')], engine);

    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      nodeId: 'a', nodeName: 'a', kind: 'agent', model: 'fake/writer', mode: 'live', temperature: 0.2, maxTokens: 300,
    });
    expect(recorded[0].messages).toEqual(calls[0].messages);
    expect(calls[0].messages[0]).toEqual({ role: 'system', content: 'Be brief.' });
  });

  it('records a mock agent call too, once per loop pass, without calling a model', async () => {
    const engine = makeEngine();
    const recorded = record(engine);
    const nodes = [
      node('p', 'prompt', { text: 'draft' }),
      node('loop', 'loop', { maxIterations: 2 }),
      node('body', 'agent', { mode: 'mock', model: 'fake/writer', prompt: 'Improve: {{input}}' }),
      node('out', 'result'),
    ];
    const edges = [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 'loop'), edge('loop', 'out', 'exit')];

    await runParallel(nodes, edges, engine);

    expect(calls).toHaveLength(0);
    expect(recorded.map(c => [c.nodeId, c.mode])).toEqual([['body', 'mock'], ['body', 'mock']]);
    expect(recorded[0].messages).toEqual([{ role: 'user', content: 'Improve: draft' }]);
    expect(new Set(recorded.map(c => c.id)).size).toBe(2);
  });

  it('records router and loop judge calls', async () => {
    behaviour.judge = { reply: 'none' };
    const cost = vi.spyOn(fakeProvider, 'calculateCost').mockReturnValue(0);
    try {
      const engine = makeEngine();
      const recorded = record(engine);
      const nodes = [
        node('p', 'prompt', { text: 'hello' }),
        node('route', 'router', {
          strategy: 'llm-judge', judgeModel: 'fake/judge', defaultRoute: 'default',
          routes: [
            { id: 'r1', label: 'Urgent', condition: { type: 'llm-judge', judgePrompt: 'Urgent?' } },
            { id: 'r2', label: 'Billing', condition: { type: 'llm-judge', judgePrompt: 'Billing?' } },
          ],
        }),
        node('loop', 'loop', { maxIterations: 2, breakCondition: { type: 'llm-judge', prompt: 'Good enough?', provider: 'fake', model: 'judge' } }),
        node('body', 'agent', { mode: 'mock', prompt: 'Improve' }),
      ];
      const edges = [edge('p', 'route'), edge('route', 'loop', 'default'), edge('loop', 'body', 'continue'), edge('body', 'loop')];

      await runParallel(nodes, edges, engine);

      const judges = recorded.filter(c => c.kind !== 'agent');
      expect(judges.map(c => [c.kind, c.label])).toEqual([
        ['router-judge', 'Route "Urgent"'],
        ['router-judge', 'Route "Billing"'],
        ['loop-judge', 'After pass 0'],
        ['loop-judge', 'After pass 1'],
      ]);
      expect(judges.every(c => c.model === 'fake/judge' && c.mode === 'live')).toBe(true);
      expect(judges.map(c => c.messages)).toEqual(calls.map(c => c.messages));
    } finally {
      cost.mockRestore();
    }
  });
});

// --- Providers without a key, and providers that do not exist -----------------

describe('providers', () => {
  registerProvider({ ...fakeProvider, name: 'nokey', requiresApiKey: false, calculateCost: () => 0 });

  // A key is stored for every provider but `nokey`
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === 'apiKey_nokey' ? null : 'test-key'),
      setItem: () => {},
      removeItem: () => {},
    });
  });

  const errorsOf = (engine: Engine) => {
    const errors: Record<string, string> = {};
    engine.emitter.on('node:error', e => { errors[e.nodeId] = e.error; });
    return errors;
  };

  it('runs a live agent on a provider that needs no key', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);

    await runParallel([node('a', 'agent', { mode: 'live', model: 'nokey/vendor/model-x', prompt: 'Hi' })], [], engine);

    expect(t.errored).toEqual([]);
    expect(t.outputs.a).toBe('reply from vendor/model-x');
    expect(calls.map(c => c.model)).toEqual(['vendor/model-x']);
  });

  const judgeRouter = (judgeModel: string) => [
    node('p', 'prompt', { text: 'help' }),
    node('route', 'router', {
      strategy: 'llm-judge',
      judgeModel,
      routes: [{ id: 'r1', label: 'Urgent', condition: { type: 'llm-judge', judgePrompt: 'Urgent?' } }],
    }),
    node('urgent', 'result'),
  ];
  const judgeEdges = [edge('p', 'route'), edge('route', 'urgent', 'r1')];

  it('runs a live router judge on a provider that needs no key', async () => {
    behaviour['vendor/judge'] = { reply: 'Urgent' };
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);

    await runParallel(judgeRouter('nokey/vendor/judge'), judgeEdges, engine);

    expect(t.errored).toEqual([]);
    expect(t.started).toContain('urgent');
    expect(calls.map(c => c.model)).toEqual(['vendor/judge']);
  });

  const judgeLoop = (provider: string) => [
    node('p', 'prompt', { text: 'draft' }),
    node('loop', 'loop', {
      maxIterations: 3,
      breakCondition: { type: 'llm-judge', prompt: 'Good enough?', provider, model: 'vendor/judge' },
    }),
    node('body', 'agent', { mode: 'mock', prompt: 'Improve' }),
    node('out', 'result'),
  ];
  const loopEdges = [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 'loop'), edge('loop', 'out', 'exit')];

  it('runs a live loop judge on a provider that needs no key', async () => {
    behaviour['vendor/judge'] = { reply: 'BREAK' };
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);

    await runParallel(judgeLoop('nokey'), loopEdges, engine);

    expect(calls.map(c => c.model)).toEqual(['vendor/judge']);
    expect(t.started).not.toContain('body');
    expect(t.logs.some(l => l.includes('break condition met'))).toBe(true);
  });

  it('gives router and loop judges room for a model that thinks before it answers', async () => {
    behaviour['vendor/judge'] = { reply: 'Urgent BREAK' };

    await runParallel(judgeRouter('nokey/vendor/judge'), judgeEdges, makeEngine({ errorPolicy: 'skip' }));
    await runParallel(judgeLoop('nokey'), loopEdges, makeEngine({ errorPolicy: 'skip' }));

    expect(calls.map(c => c.maxTokens)).toEqual([JUDGE_MAX_TOKENS, JUDGE_MAX_TOKENS]);
    expect(JUDGE_MAX_TOKENS).toBeGreaterThanOrEqual(1024);
  });

  it.each(['', ' \n '])('fails a router whose judge returns no text (%j)', async (reply) => {
    behaviour['vendor/judge'] = { reply };
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);
    const errors = errorsOf(engine);

    await runParallel(judgeRouter('nokey/vendor/judge'), judgeEdges, engine);

    expect(errors.route).toBe('The judge model returned no text.');
    expect(t.started).not.toContain('urgent');
  });

  it.each(['', ' \n '])('fails a loop whose judge returns no text (%j)', async (reply) => {
    behaviour['vendor/judge'] = { reply };
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);
    const errors = errorsOf(engine);

    await runParallel(judgeLoop('nokey'), loopEdges, engine);

    expect(errors.loop).toBe('The judge model returned no text.');
    expect(t.started).not.toContain('body');
  });

  it('a loop judge whose call fails still lets the loop go on', async () => {
    behaviour['vendor/judge'] = { fail: 'rate limited' };
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await runParallel(judgeLoop('nokey'), loopEdges, engine);
    error.mockRestore();

    expect(t.errored).toEqual([]);
    expect(t.started).toContain('body');
  });

  it('fails a loop whose live judge has no key, instead of running it to its limit', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    const engine = makeEngine({ errorPolicy: 'skip' });
    const t = track(engine);
    const errors = errorsOf(engine);

    await runParallel(judgeLoop('fake'), loopEdges, engine);

    expect(errors.loop).toBe('No API key found for provider "fake"');
    expect(t.started).not.toContain('body');
    expect(calls).toEqual([]);
  });

  it('fails a loop whose judge provider does not exist', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const errors = errorsOf(engine);

    await runParallel(judgeLoop('gone'), loopEdges, engine);

    expect(errors.loop).toBe('No provider called `gone`. Add it as an endpoint in Settings.');
  });

  it('fails a router whose judge provider does not exist', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const errors = errorsOf(engine);

    await runParallel(judgeRouter('gone/some-model'), judgeEdges, engine);

    expect(errors.route).toBe('No provider called `gone`. Add it as an endpoint in Settings.');
  });

  it('fails an agent whose provider does not exist', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const errors = errorsOf(engine);

    await runParallel([node('a', 'agent', { mode: 'live', model: 'gone/some-model', prompt: 'Hi' })], [], engine);

    expect(errors.a).toBe('No provider called `gone`. Add it as an endpoint in Settings.');
  });

  it('fails an agent whose model has no slash', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const errors = errorsOf(engine);

    await runParallel([node('a', 'agent', { mode: 'live', model: 'gpt-4o', prompt: 'Hi' })], [], engine);

    expect(errors.a).toBe('Write the model as provider/model-id.');
  });

  it('fails a router whose judge model has no slash', async () => {
    const engine = makeEngine({ errorPolicy: 'skip' });
    const errors = errorsOf(engine);

    await runParallel(judgeRouter('gpt-4o'), judgeEdges, engine);

    expect(errors.route).toBe('Write the model as provider/model-id.');
  });
});

// --- Stored endpoints ----------------------------------------------------

describe('stored endpoints', () => {
  it('runs a live agent and a live judge on a stored endpoint whose model ID has slashes', async () => {
    const stored = JSON.stringify([{ name: 'local', baseUrl: 'http://localhost:1234/v1' }]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'endpoints' ? stored : null) });
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
      if (String(input).endsWith('/models')) return json({ data: [] });
      const { model } = JSON.parse(String(init?.body)) as { model: string };
      sent.push(model);
      return json({
        model,
        choices: [{ message: { role: 'assistant', content: model.endsWith('judge') ? 'Urgent' : 'endpoint reply' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      });
    });

    try {
      expect(syncEndpointProviders()).toEqual(['local']);
      const engine = makeEngine();
      const t = track(engine);

      const { stats } = await runParallel(
        [
          node('a', 'agent', { mode: 'live', model: 'local/meta-llama/llama-3.1-70b', prompt: 'Do the thing' }),
          node('route', 'router', {
            strategy: 'llm-judge',
            judgeModel: 'local/meta-llama/judge',
            routes: [{ id: 'r1', label: 'Urgent', condition: { type: 'llm-judge', judgePrompt: 'Urgent?' } }],
          }),
          node('urgent', 'result'),
        ],
        [edge('a', 'route'), edge('route', 'urgent', 'r1')],
        engine,
      );

      expect(t.errored).toEqual([]);
      expect(sent).toEqual(['meta-llama/llama-3.1-70b', 'meta-llama/judge']);
      expect(t.outputs.a).toBe('endpoint reply');
      expect(t.started).toContain('urgent');
      expect(stats.nodes.map(n => n.costUsd ?? 0)).toEqual([0, 0, 0]);
      expect(stats.totalCostUsd).toBe(0);
    } finally {
      unregisterProvider('local');
      vi.unstubAllGlobals();
    }
  });
});

describe('built-in templates as batches', () => {
  const batchable = BUILT_IN_TEMPLATES.filter(t => {
    const types = t.buildWorkflow().nodes.map(n => n.type);
    return types.includes('prompt') && types.includes('result');
  });

  it.each(batchable.map(t => [t.name, t] as const))('%s runs two mock rows without an error', async (_name, template) => {
    const built = template.buildWorkflow();
    const nodes = mockable(built.nodes);
    const { edges } = built;
    const prompt = nodes.find(n => n.type === 'prompt')!;
    const { name, text } = prompt.data as { name: string; text: string };
    const columns = [name];
    const { mapping, problems } = matchColumns(columns, nodes);
    expect(problems).toEqual([]);

    const rows = await runBatch({
      nodes, edges, mapping, // The template's own text, so a keyword router finds its route
      dataset: { columns, rows: [[text], [`${text} (again)`]] },
      concurrency: 2, signal: new AbortController().signal, onRow: () => {},
    });

    const reviewed = nodes.some(n => n.type === 'human-review');
    for (const row of rows) {
      expect(row.error).toBeUndefined();
      expect(['done', ...(reviewed ? ['needs-review'] : [])]).toContain(row.status);
    }
  });
});

// --- Score node ----------------------------------------------------------

describe('a Score node in a run', () => {
  const scored = (scoreData: Record<string, unknown>) => ({
    nodes: [
      node('p', 'prompt', { text: 'Write a reply' }),
      node('a', 'agent', { mode: 'mock', mockResponses: ['A refund is due'] }),
      node('s', 'score', scoreData),
      node('out', 'result'),
    ],
    edges: [edge('p', 'a'), edge('a', 's'), edge('s', 'out')],
  });
  const liveJudge = { mode: 'judge', rules: [], judge: { model: 'fake/judge', rubric: 'Is it clear?', scale: '1-5', passMark: 3, mode: 'live' } };

  it('hands the text on to the Result and puts the score in the run stats', async () => {
    const engine = makeEngine();
    const t = track(engine);
    const { nodes, edges } = scored({ mode: 'rules', rules: [{ id: 'r', type: 'contains', text: 'apology' }] });

    const { stats } = await runParallel(nodes, edges, engine);

    expect(t.outputs.out).toContain('A refund is due');
    expect(t.errored).toEqual([]);
    const entry = stats.nodes.find(n => n.nodeId === 's')!;
    expect(entry.status).toBe('completed');
    expect(entry.score).toMatchObject({ nodeId: 's', mode: 'rules', passed: false, value: 0 });
    expect(stats.nodes.filter(n => n.score)).toHaveLength(1);
  });

  it('counts a live judge\'s tokens and gives its score', async () => {
    behaviour.judge = { reply: '{"score":5,"reason":"Very clear."}' };
    const engine = makeEngine();
    const { nodes, edges } = scored(liveJudge);

    const { stats } = await runParallel(nodes, edges, engine);

    const entry = stats.nodes.find(n => n.nodeId === 's')!;
    expect(entry.score).toMatchObject({ value: 5, passed: true, reason: 'Very clear.', model: 'fake/judge' });
    expect(entry.promptTokens).toBe(10);
    expect(entry.completionTokens).toBe(5);
  });

  it('a judge that fails leaves the run whole: the Result gets the text and nothing is in error', async () => {
    behaviour.judge = { fail: '503 overloaded' };
    const engine = makeEngine();
    const t = track(engine);
    const { nodes, edges } = scored(liveJudge);

    const { stats } = await runParallel(nodes, edges, engine);

    expect(t.outputs.out).toContain('A refund is due');
    expect(t.errored).toEqual([]);
    expect(stats.nodes.some(n => n.status === 'error')).toBe(false);
    expect(stats.nodes.find(n => n.nodeId === 's')!.score).toBeUndefined();
    expect(t.logs.some(l => l.includes('Not scored. 503 overloaded'))).toBe(true);
  });

  it('is scored on every pass of a loop', async () => {
    const engine = makeEngine();
    const nodes = [
      node('p', 'prompt', { text: 'draft' }),
      node('loop', 'loop', { maxIterations: 5, breakCondition: { type: 'keyword', keywords: ['APPROVED'], caseSensitive: true } }),
      node('body', 'agent', { mode: 'mock', mockResponses: ['needs work', 'better', 'done. APPROVED'] }),
      node('s', 'score', { mode: 'rules', rules: [{ id: 'r', type: 'contains', text: 'APPROVED', caseSensitive: true }] }),
      node('out', 'result'),
    ];
    const edges = [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 's'), edge('s', 'loop'), edge('loop', 'out', 'exit')];

    const { stats } = await runParallel(nodes, edges, engine);

    const passes = stats.nodes.filter(n => n.nodeId === 's');
    expect(passes.map(n => n.score?.passed)).toEqual([false, false, true]);
    expect(lastScores(stats)).toHaveLength(1);
    expect(lastScores(stats)[0].passed).toBe(true);
  });
});
