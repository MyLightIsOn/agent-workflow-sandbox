import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useWorkflowStore, initialWorkflowState, modelCallMode, setLiveWarningDismissed } from '@/lib/store/workflow-store';
import { registerNodeExecutor } from '@/lib/execution/node-executor';
import type { TypedNode } from '@/types';
import { registerProvider, unregisterProvider } from '@/lib/providers/registry';
import type { ModelProvider } from '@/lib/providers/base';
import type { Edge } from '@xyflow/react';
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in';
import { startWorkflowHistory } from '@/lib/store/workflow-history';

// Drives the store's `run` action exactly as the editor's Run button does:
// the page calls `run()` and nothing else.

const getStore = () => useWorkflowStore.getState();

// A node that stays busy until the test releases it
let releaseSlowNode: () => void = () => {};
registerNodeExecutor({
  type: 'test-slow',
  async execute() {
    await new Promise<void>(resolve => { releaseSlowNode = resolve; });
    return { output: 'slow done' };
  },
});

const node = (id: string, type: string, data: Record<string, unknown> = {}): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);

const edge = (source: string, target: string, sourceHandle?: string): Edge =>
  ({ id: `${source}-${target}`, source, target, sourceHandle });

const simpleWorkflow = () => ({
  nodes: [node('prompt', 'prompt', { text: 'hello' }), node('result', 'result')],
  edges: [edge('prompt', 'result')],
});

const slowWorkflow = () => ({
  nodes: [node('slow', 'test-slow'), node('result', 'result')],
  edges: [edge('slow', 'result')],
});

const stateOf = (id: string) =>
  getStore().nodes.find(n => n.id === id)?.data.executionState;

beforeEach(async () => {
  // Make sure nothing from a previous test is still in flight
  getStore().cancel();
  releaseSlowNode();
  useWorkflowStore.setState({ ...initialWorkflowState });
  // History auto-save is fire-and-forget; there is no server in unit tests
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}'))));
});

describe('workflow store: run', () => {
  it('runs the workflow from an idle store and returns to idle', async () => {
    useWorkflowStore.setState(simpleWorkflow());

    const running = getStore().run();
    expect(getStore().executionStatus).toBe('running');
    await running;

    expect(getStore().executionStatus).toBe('idle');
    expect(stateOf('prompt')).toBe('completed');
    expect(stateOf('result')).toBe('completed');
    expect(getStore().logs.some(l => l.includes('hello'))).toBe(true);
    expect(getStore().logs.at(-1)).toContain('Done');
    expect(getStore().runStats).toHaveLength(1);
  });

  it('saves the run to history', async () => {
    useWorkflowStore.setState(simpleWorkflow());
    await getStore().run();

    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/runs');
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.status).toBe('completed');
    expect(body.outputs).toHaveLength(2);
  });

  describe('scores', () => {
    const scored = (scoreData: Record<string, unknown>) => ({
      nodes: [
        node('p', 'prompt', { text: 'hello' }),
        node('a', 'agent', { mode: 'mock', mockResponses: ['A refund is due'] }),
        node('s', 'score', scoreData),
        node('r', 'result'),
      ],
      edges: [edge('p', 'a'), edge('a', 's'), edge('s', 'r')],
    });
    const savedBody = () => JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);

    it('saves the score of a Score node with the run', async () => {
      useWorkflowStore.setState(scored({ mode: 'rules', rules: [{ id: 'r', type: 'contains', text: 'apology' }] }));
      await getStore().run();

      expect(savedBody().status).toBe('completed');
      expect(savedBody().scores).toEqual([{
        nodeId: 's', nodeName: 's', mode: 'rules', scale: 'pass-fail', value: 0, passed: false,
        reason: 'Does not contain "apology"',
      }]);
    });

    it('saves one score for a node in a loop: that of the last pass', async () => {
      useWorkflowStore.setState({
        nodes: [
          node('p', 'prompt', { text: 'draft' }),
          node('loop', 'loop', { maxIterations: 5, breakCondition: { type: 'keyword', keywords: ['APPROVED'], caseSensitive: true } }),
          node('body', 'agent', { mode: 'mock', mockResponses: ['needs work', 'better', 'done. APPROVED'] }),
          node('s', 'score', { mode: 'rules', rules: [{ id: 'r', type: 'contains', text: 'APPROVED', caseSensitive: true }] }),
          node('r', 'result'),
        ],
        edges: [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 's'), edge('s', 'loop'), edge('loop', 'r', 'exit')],
      });
      await getStore().run();

      expect(savedBody().scores).toHaveLength(1);
      expect(savedBody().scores[0]).toMatchObject({ nodeId: 's', passed: true });
    });

    it('saves a run whose judge could not be called as completed, with no score', async () => {
      // No provider answers to this name once the key check is past, so the call itself fails
      vi.stubGlobal('window', {});
      vi.stubGlobal('localStorage', { getItem: () => 'test-key', setItem: () => {}, removeItem: () => {} });
      const failing = { name: 'scorestorefail', models: [], supportsStreaming: false,
        complete: async () => { throw new Error('503 overloaded'); },
        stream() { throw new Error('not used'); }, validateApiKey: async () => true, calculateCost: () => 0 };
      registerProvider(failing as unknown as ModelProvider);
      try {
        useWorkflowStore.setState(scored({
          mode: 'judge', rules: [],
          judge: { model: 'scorestorefail/judge', rubric: 'Is it clear?', scale: '1-5', passMark: 3, mode: 'live' },
        }));
        await getStore().run();

        expect(savedBody().status).toBe('completed');
        expect(savedBody().scores).toEqual([]);
        expect(stateOf('r')).toBe('completed');
      } finally {
        unregisterProvider('scorestorefail');
        vi.unstubAllGlobals();
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}'))));
      }
    });

    it('clears the last run\'s score when a run starts, so a node the run does not reach shows none', async () => {
      const stale = { nodeId: 's', nodeName: 's', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'The rule passed' };
      const workflow = scored({ mode: 'rules', rules: [{ id: 'r', type: 'contains', text: 'refund' }], lastScore: stale });
      const other = node('idle', 'score', { mode: 'rules', rules: [], scoreError: 'old error', lastScore: stale });
      useWorkflowStore.setState({ ...workflow, nodes: [...workflow.nodes, other] });
      const dataOf = (id: string) => getStore().nodes.find(n => n.id === id)!.data as { lastScore?: unknown; scoreError?: string };

      const running = getStore().run();
      expect(dataOf('s').lastScore).toBeUndefined();
      expect(dataOf('idle').lastScore).toBeUndefined();
      expect(dataOf('idle').scoreError).toBeUndefined();
      getStore().cancel();
      await running;
    });

    it('says so in the browser console when the server refuses the run', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{"error":"Invalid scores"}', { status: 400 }))));
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        useWorkflowStore.setState(simpleWorkflow());
        await getStore().run();
        await vi.waitFor(() => expect(logged).toHaveBeenCalled());
        expect(String(logged.mock.calls[0].join(' '))).toContain('400');
      } finally {
        logged.mockRestore();
      }
    });

    it('sends an empty list for a run with no Score node', async () => {
      useWorkflowStore.setState(simpleWorkflow());
      await getStore().run();
      expect(savedBody().scores).toEqual([]);
    });
  });

  it('can run again after a run finishes', async () => {
    useWorkflowStore.setState(simpleWorkflow());
    await getStore().run();
    await getStore().run();

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    expect(stateOf('result')).toBe('completed');
  });

  it('ignores a second run while one is in flight', async () => {
    useWorkflowStore.setState(slowWorkflow());

    const first = getStore().run();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('executing'));

    await getStore().run(); // returns immediately
    expect(getStore().executionStatus).toBe('running');
    expect(getStore().logs.filter(l => l.includes('Executing')).length).toBe(1);

    releaseSlowNode();
    await first;
    expect(getStore().executionStatus).toBe('idle');
    expect(stateOf('result')).toBe('completed');
  });

  it('clears the route a router took on the previous run', async () => {
    const router = node('router', 'router', {
      strategy: 'keyword',
      routes: [
        { id: 'a', label: 'A', condition: { type: 'keyword', keywords: ['alpha'], matchMode: 'any' } },
        { id: 'b', label: 'B', condition: { type: 'keyword', keywords: ['beta'], matchMode: 'any' } },
      ],
    });
    useWorkflowStore.setState({
      nodes: [node('prompt', 'prompt', { text: 'alpha' }), router, node('on-a', 'result'), node('on-b', 'result')],
      edges: [edge('prompt', 'router'), edge('router', 'on-a', 'a'), edge('router', 'on-b', 'b')],
    });

    await getStore().run();
    expect(stateOf('on-a')).toBe('completed');
    expect(stateOf('on-b')).toBe('idle');

    getStore().updateNodeData('prompt', { text: 'beta' });
    await getStore().run();
    expect(stateOf('on-a')).toBe('idle');
    expect(stateOf('on-b')).toBe('completed');
    expect((getStore().nodes.find(n => n.id === 'router')?.data as { executedRoute?: string }).executedRoute).toBe('b');
  });
});

describe('workflow store: run status in history', () => {
  registerNodeExecutor({
    type: 'test-always-fails',
    async execute() { throw new Error('boom'); },
  });

  const savedStatus = () => {
    const [, init] = vi.mocked(fetch).mock.calls.at(-1)!;
    return JSON.parse((init as RequestInit).body as string).status;
  };

  it('a run where a failed node was skipped is saved as an error', async () => {
    useWorkflowStore.setState({
      nodes: [node('bad', 'test-always-fails'), node('result', 'result')],
      edges: [edge('bad', 'result')],
    });

    const running = getStore().run();
    await vi.waitFor(() => expect(getStore().currentError).not.toBeNull());
    getStore().errorRecoveryAction.current = 'skip';
    await running;

    expect(stateOf('result')).toBe('completed');
    expect(savedStatus()).toBe('error');
  });

  it('a graph with a cycle is saved as an error and its nodes are marked', async () => {
    useWorkflowStore.setState({
      nodes: [node('a', 'result'), node('b', 'result')],
      edges: [edge('a', 'b'), edge('b', 'a')],
    });

    await getStore().run();

    expect(stateOf('a')).toBe('error');
    expect(stateOf('b')).toBe('error');
    expect(getStore().executionStatus).toBe('idle');
    expect(savedStatus()).toBe('error');
  });
});

describe('workflow store: pause, resume, cancel', () => {
  it('cancel stops the run even while a node is busy, and a new run can start', async () => {
    useWorkflowStore.setState(slowWorkflow());

    const first = getStore().run();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('executing'));

    getStore().cancel();
    expect(getStore().executionStatus).toBe('idle');
    expect(stateOf('slow')).toBe('idle');

    // The busy node finishing later must not leak into the UI or run downstream nodes
    releaseSlowNode();
    await first;
    expect(stateOf('slow')).toBe('idle');
    expect(stateOf('result')).toBe('idle');
    expect(getStore().executionStatus).toBe('idle');

    useWorkflowStore.setState(simpleWorkflow());
    await getStore().run();
    expect(stateOf('result')).toBe('completed');
  });

  it('pause holds the run before the next node; resume continues it', async () => {
    useWorkflowStore.setState(slowWorkflow());

    const running = getStore().run();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('executing'));

    getStore().pause();
    expect(getStore().executionStatus).toBe('paused');
    releaseSlowNode();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('completed'));
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(stateOf('result')).toBe('idle');

    getStore().resume();
    expect(getStore().executionStatus).toBe('running');
    await running;
    expect(stateOf('result')).toBe('completed');
  });

  it('a human review request is answered through setReviewDecision', async () => {
    useWorkflowStore.setState({
      nodes: [
        node('prompt', 'prompt', { text: 'draft' }),
        node('review', 'human-review', { reviewMode: 'approve-reject' }),
        node('result', 'result'),
      ],
      edges: [edge('prompt', 'review'), edge('review', 'result')],
    });

    const running = getStore().run();
    await vi.waitFor(() => expect(getStore().reviewRequest).not.toBeNull());
    expect(getStore().reviewRequest?.content).toBe('draft');

    // What the modal does on Approve
    getStore().setReviewDecision({ decision: 'approved' });
    getStore().setReviewRequest(null);

    await running;
    expect(stateOf('result')).toBe('completed');
    expect(getStore().reviewRequest).toBeNull();
  });
});

describe('workflow store: stale run output', () => {
  it('clears the previous run stats when a new run starts', async () => {
    useWorkflowStore.setState(slowWorkflow());
    const first = getStore().run();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('executing'));
    releaseSlowNode();
    await first;
    expect(getStore().runStats).not.toBeNull();

    const second = getStore().run();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('executing'));
    expect(getStore().runStats).toBeNull();

    releaseSlowNode();
    await second;
    expect(getStore().runStats).not.toBeNull();
  });

  it('replaceWorkflow clears the console, stats, memory and audit trail', async () => {
    useWorkflowStore.setState({ ...simpleWorkflow(), workflowName: 'Old', selectedId: 'prompt' });
    await getStore().run();
    expect(getStore().logs.length).toBeGreaterThan(0);
    expect(getStore().runMemory).not.toBeNull();

    getStore().replaceWorkflow({ nodes: [node('other', 'prompt', { text: 'x' })], edges: [], name: 'New' });

    const s = getStore();
    expect(s.nodes.map(n => n.id)).toEqual(['other']);
    expect(s.workflowName).toBe('New');
    expect(s.selectedId).toBeNull();
    expect(s.logs).toEqual([]);
    expect(s.runStats).toBeNull();
    expect(s.runMemory).toBeNull();
    expect(s.runAuditLog).toBeNull();
  });

  it('replaceWorkflow stops a run in flight', async () => {
    useWorkflowStore.setState(slowWorkflow());
    const running = getStore().run();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('executing'));

    getStore().replaceWorkflow(simpleWorkflow());
    expect(getStore().executionStatus).toBe('idle');
    expect(getStore().logs).toEqual([]);

    releaseSlowNode();
    await running;
    expect(getStore().runStats).toBeNull();
    expect(getStore().nodes.map(n => n.id)).toEqual(['prompt', 'result']);
    expect(stateOf('result')).not.toBe('completed');

    await getStore().run();
    expect(stateOf('result')).toBe('completed');
  });
});

describe('switching agents to live', () => {
  const modeOf = (id: string) => (getStore().nodes.find(n => n.id === id)?.data as { mode?: string }).mode;
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { storage.set(k, v); },
      removeItem: (k: string) => { storage.delete(k); },
    });
    useWorkflowStore.setState({
      nodes: [node('a', 'agent', { mode: 'mock' }), node('b', 'agent', { mode: 'mock' }), node('p', 'prompt')],
      pendingLive: null,
    });
  });

  it('asks first, and changes nothing until confirmed', () => {
    getStore().requestLive();
    expect(getStore().pendingLive).toEqual({ nodeIds: undefined });
    expect([modeOf('a'), modeOf('b')]).toEqual(['mock', 'mock']);

    getStore().confirmLive();
    expect(getStore().pendingLive).toBeNull();
    expect([modeOf('a'), modeOf('b')]).toEqual(['live', 'live']);
  });

  it('cancelling leaves the agents in mock', () => {
    getStore().requestLive();
    getStore().cancelLive();
    expect(getStore().pendingLive).toBeNull();
    expect([modeOf('a'), modeOf('b')]).toEqual(['mock', 'mock']);
  });

  it('switches only the agents asked for', () => {
    getStore().requestLive(['b']);
    getStore().confirmLive();
    expect([modeOf('a'), modeOf('b')]).toEqual(['mock', 'live']);
  });

  it('switches straight away once the warning has been dismissed for good', () => {
    setLiveWarningDismissed(true);
    getStore().requestLive();
    expect(getStore().pendingLive).toBeNull();
    expect([modeOf('a'), modeOf('b')]).toEqual(['live', 'live']);
  });

  it('switches LLM judges along with the agents, and back', () => {
    useWorkflowStore.setState({
      nodes: [
        node('a', 'agent', { mode: 'mock' }),
        node('route', 'router', { strategy: 'llm-judge', judgeMode: 'mock', routes: [] }),
        node('keywords', 'router', { strategy: 'keyword', routes: [] }),
        node('loop', 'loop', { breakCondition: { type: 'llm-judge', prompt: '', provider: 'fake', model: 'judge', mode: 'mock' } }),
      ],
    });
    const modes = () => getStore().nodes.map(modelCallMode);

    expect(modes()).toEqual(['mock', 'mock', null, 'mock']);
    getStore().requestLive();
    getStore().confirmLive();
    expect(modes()).toEqual(['live', 'live', null, 'live']);
    expect((getStore().nodes[2].data as { judgeMode?: string }).judgeMode).toBeUndefined();

    getStore().setAgentsMode('mock');
    expect(modes()).toEqual(['mock', 'mock', null, 'mock']);
  });

  it('treats a judge saved without a mode as live', () => {
    expect(modelCallMode(node('route', 'router', { strategy: 'llm-judge', routes: [] }))).toBe('live');
    expect(modelCallMode(node('loop', 'loop', { breakCondition: { type: 'llm-judge' } }))).toBe('live');
  });
});

describe('undo history and runs', () => {
  registerNodeExecutor({
    type: 'test-history-tool',
    async execute({ inputs }) { return { output: `tool(${inputs.join('|').slice(0, 20)})` }; },
  });

  // Mock mode with canned tools: no network, no keys
  const mockable = (nodes: TypedNode[]) => nodes.map(n => {
    if (n.type === 'agent') return { ...n, data: { ...n.data, mode: 'mock' } } as TypedNode;
    if (n.type === 'tool') return { ...n, type: 'test-history-tool' } as unknown as TypedNode;
    if (n.type === 'document') return { ...n, data: { ...n.data, content: 'Some document text. More text.' } } as TypedNode;
    return n;
  });

  // Node types no built-in template has, which write to their own settings as they run
  it.each([
    ['a Memory node that stores keys', {
      nodes: [node('p', 'prompt', { text: '{"topic":"x"}' }), node('m', 'memory', { scope: 'workflow', keys: [] }), node('r', 'result')],
      edges: [edge('p', 'm'), edge('m', 'r')],
    }],
    ['a Human Review node with several reviewers', {
      nodes: [
        node('p', 'prompt', { text: 'draft' }),
        node('h', 'human-review', {
          reviewMode: 'approve-reject',
          multiReview: { enabled: true, reviewerCount: 2, approvalRule: { type: 'all-required' } },
        }),
        node('r', 'result'),
      ],
      edges: [edge('p', 'h'), edge('h', 'r')],
    }],
  ] as const)('running %s adds nothing to the undo history', async (_name, workflow) => {
    getStore().replaceWorkflow({ nodes: [...workflow.nodes], edges: [...workflow.edges] });
    const history = startWorkflowHistory();
    const unsubscribe = useWorkflowStore.subscribe(state => {
      if (state.reviewRequest && !state.reviewDecision.current) state.setReviewDecision({ decision: 'approved' });
    });

    try {
      await getStore().run();

      expect(stateOf('r')).toBe('completed');
      expect(getStore().canUndo).toBe(false);
    } finally {
      unsubscribe();
      history.stop();
    }
  });

  it('running a Score node adds nothing to the undo history, and each run replaces its last score', async () => {
    const rule = (text: string) => [{ id: 'r', type: 'contains', text }];
    getStore().replaceWorkflow({
      nodes: [
        node('p', 'prompt', { text: 'hello' }),
        node('a', 'agent', { mode: 'mock', mockResponses: ['A refund is due'] }),
        node('s', 'score', { mode: 'rules', rules: rule('refund'), judge: { model: 'openai/gpt-6-luna', rubric: '', scale: 'pass-fail', passMark: 3, mode: 'mock' } }),
        node('r', 'result'),
      ],
      edges: [edge('p', 'a'), edge('a', 's'), edge('s', 'r')],
    });
    const history = startWorkflowHistory();
    const lastScore = () => (getStore().nodes.find(n => n.id === 's')!.data as { lastScore?: { passed: boolean } }).lastScore;

    try {
      await getStore().run();

      expect(stateOf('r')).toBe('completed');
      expect(lastScore()?.passed).toBe(true);
      expect(getStore().canUndo).toBe(false);

      getStore().setNodes(nodes => nodes.map(n => (n.id === 's' ? { ...n, data: { ...n.data, rules: rule('apology') } } as TypedNode : n)));
      await getStore().run();

      expect(lastScore()?.passed).toBe(false);
      expect(stateOf('s')).toBe('completed');
    } finally {
      history.stop();
    }
  });

  it.each(BUILT_IN_TEMPLATES.map(t => [t.name, t] as const))('running %s adds nothing to the undo history', async (_name, template) => {
    const { nodes, edges } = template.buildWorkflow();
    getStore().replaceWorkflow({ nodes: mockable(nodes), edges });
    const history = startWorkflowHistory();
    // Stands in for the reviewer and for Skip in the error panel
    const unsubscribe = useWorkflowStore.subscribe(state => {
      if (state.reviewRequest && !state.reviewDecision.current) state.setReviewDecision({ decision: 'approved' });
      if (state.currentError && !state.errorRecoveryAction.current) state.errorRecoveryAction.current = 'skip';
    });

    try {
      await getStore().run();

      expect(getStore().nodes.some(n => n.data.executionState === 'completed')).toBe(true);
      expect(getStore().canUndo).toBe(false);
      expect(history.undo()).toBe(false);
    } finally {
      unsubscribe();
      history.stop();
    }
  });
});

describe('workflow store: the prompt version a run is saved with', () => {
  const v = (number: number, prompt: string) => ({ id: `id${number}`, number, prompt, savedAt: number });
  const savedAgent = () => {
    const [, init] = vi.mocked(fetch).mock.calls.at(-1)!;
    const nodes = JSON.parse((init as RequestInit).body as string).workflow.nodes as TypedNode[];
    return nodes.find(n => n.id === 'agent')!.data as { prompt: string; promptVersion?: number; promptVersions?: unknown[] };
  };
  const setAgent = (patch: Record<string, unknown>) =>
    getStore().setNodes(nodes => nodes.map(n => (n.id === 'agent' ? ({ ...n, data: { ...n.data, ...patch } } as TypedNode) : n)));

  it('saves the prompt a run started with, not an edit made while it ran', async () => {
    useWorkflowStore.setState({
      nodes: [
        node('slow', 'test-slow'),
        node('agent', 'agent', { prompt: 'first', mode: 'mock', promptVersions: [v(1, 'first')], promptVersion: 1 }),
        node('result', 'result'),
      ],
      edges: [edge('slow', 'agent'), edge('agent', 'result')],
    });

    const running = getStore().run();
    await vi.waitFor(() => expect(stateOf('slow')).toBe('executing'));
    setAgent({ prompt: 'second' });
    releaseSlowNode();
    await running;

    expect(stateOf('agent')).toBe('completed');
    expect(savedAgent()).toMatchObject({ prompt: 'first', promptVersion: 1 });
    expect((getStore().nodes.find(n => n.id === 'agent')!.data as { prompt: string }).prompt).toBe('second');
  });

  it('saves the prompt a retried agent ran with', async () => {
    useWorkflowStore.setState({
      nodes: [
        node('prompt', 'prompt', { text: 'hello' }),
        // Live with a provider nobody registered: the first execution fails
        node('agent', 'agent', { prompt: 'first', mode: 'live', model: 'no-such-provider/x', promptVersions: [v(1, 'first')], promptVersion: 1 }),
        node('result', 'result'),
      ],
      edges: [edge('prompt', 'agent'), edge('agent', 'result')],
    });

    const running = getStore().run();
    await vi.waitFor(() => expect(getStore().currentError).not.toBeNull());
    setAgent({ prompt: 'fixed', mode: 'mock', promptVersions: [v(1, 'first'), v(2, 'fixed')], promptVersion: 2 });
    getStore().errorRecoveryAction.current = 'retry';
    await running;

    expect(stateOf('agent')).toBe('completed');
    expect(savedAgent()).toMatchObject({ prompt: 'fixed', promptVersion: 2 });
    expect(savedAgent().promptVersions).toHaveLength(2);
  });
});
