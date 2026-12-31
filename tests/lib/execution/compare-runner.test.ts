import { afterEach, describe, it, expect, vi } from 'vitest';
import type { Edge } from '@xyflow/react';
import type { TypedNode } from '@/types';
import { runCompare, type CompareProvider } from '@/lib/execution/compare-runner';

const node = (id: string, type: string, data: Record<string, unknown> = {}): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);

const edge = (source: string, target: string, sourceHandle?: string): Edge =>
  ({ id: `${source}-${target}`, source, target, sourceHandle });

const provider = (model: string): CompareProvider => ({ model, displayName: model, isLocked: false });

const run = (providers: CompareProvider[], nodes: TypedNode[], edges: Edge[], setCompareLogs = () => {}) =>
  runCompare(providers, nodes, edges, setCompareLogs, providers.map(() => ({ current: 'running' as const })));

describe('runCompare', () => {
  afterEach(() => { vi.useRealTimers(); });

  it("collects each lane's node outputs", async () => {
    // Listed out of running order: the outputs follow the list
    const lanes = await run(
      [provider('openai/gpt-6-luna'), provider('anthropic/claude-haiku-5-5')],
      [
        node('out', 'result'),
        node('p', 'prompt', { text: 'question' }),
        node('a', 'agent', { name: 'Writer', mode: 'mock', prompt: 'answer', mockResponses: ['the reply'] }),
      ],
      [edge('p', 'a'), edge('a', 'out')],
    );

    expect(lanes.map(l => l.stats.provider)).toEqual(['openai/gpt-6-luna', 'anthropic/claude-haiku-5-5']);
    for (const lane of lanes) {
      expect(lane.error).toBeUndefined();
      expect(lane.outputs.map(o => [o.nodeId, o.nodeName, o.nodeType])).toEqual([
        ['out', 'out', 'result'],
        ['p', 'p', 'prompt'],
        ['a', 'Writer', 'agent'],
      ]);
      expect(lane.outputs[1].output).toBe('question');
      expect(lane.outputs[2].output).toBe('the reply');
    }
  });

  it("runs each lane's own graph, with each agent's own model", async () => {
    const graph = (reply: string) => [
      node('p', 'prompt', { text: 'question' }),
      node('a', 'agent', { name: 'Writer', mode: 'mock', model: 'google/own-model', prompt: 'answer', mockResponses: [reply] }),
    ];
    // Not the agent's model: the lane must not put it on the agent
    const providers = [{ ...provider('openai/gpt-6-luna'), displayName: 'v1' }, { ...provider('openai/gpt-6-luna'), displayName: 'v2' }];
    let logs: string[][] = [[], []];
    const lanes = await runCompare(
      providers, graph('never run'), [edge('p', 'a')],
      (update) => { logs = typeof update === 'function' ? update(logs) : update; },
      providers.map(() => ({ current: 'running' as const })),
      [graph('left reply'), graph('right reply')],
    );

    expect(lanes.map(l => l.outputs.find(o => o.nodeId === 'a')?.output)).toEqual(['left reply', 'right reply']);
    // Named by what the lane is, so the stats panel can tell them apart
    expect(lanes.map(l => l.stats.provider)).toEqual(['v1', 'v2']);
    expect(logs.every(column => column.some(line => line.includes('google/own-model')))).toBe(true);
    expect(logs.some(column => column.some(line => line.includes('openai/gpt-6-luna')))).toBe(false);
  });

  it('overrides the model of every agent in a model lane', async () => {
    let logs: string[][] = [[]];
    await runCompare(
      [provider('openai/gpt-6-luna')],
      [node('a', 'agent', { mode: 'mock', model: 'google/own-model', prompt: 'answer' })], [],
      (update) => { logs = typeof update === 'function' ? update(logs) : update; },
      [{ current: 'running' as const }],
    );
    expect(logs[0].some(line => line.includes('openai/gpt-6-luna'))).toBe(true);
    expect(logs[0].some(line => line.includes('google/own-model'))).toBe(false);
  });

  it('keeps the last output of a node that ran more than once', async () => {
    const [lane] = await run(
      [provider('openai/gpt-6-luna')],
      [
        node('p', 'prompt', { text: 'draft' }),
        node('loop', 'loop', { maxIterations: 2 }),
        node('body', 'agent', { mode: 'mock', prompt: 'improve', mockResponses: ['first pass', 'second pass'] }),
        node('out', 'result'),
      ],
      [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 'loop'), edge('loop', 'out', 'exit')],
    );

    expect(lane.stats.nodes.filter(n => n.nodeId === 'body')).toHaveLength(2);
    expect(lane.outputs.filter(o => o.nodeId === 'body').map(o => o.output)).toEqual(['second pass']);
  });

  it('leaves a failed node out of the outputs', async () => {
    const [lane] = await run([provider('openai/gpt-6-luna')], [node('p', 'prompt', { text: 'hi' }), node('x', 'test-unknown')], []);

    expect(lane.outputs.map(o => o.nodeId)).toEqual(['p']);
    expect(lane.error).toBeUndefined();
  });

  it('reports a lane whose run rejected, with empty stats and no outputs', async () => {
    const lanes = await run(
      [provider('openai/gpt-6-luna')],
      [node('p', 'prompt', { text: 'hi' })],
      [],
      () => { throw new Error('boom'); },
    );

    expect(lanes).toEqual([{
      stats: {
        provider: 'openai/gpt-6-luna', totalLatencyMs: 0, promptTokens: 0, completionTokens: 0,
        totalTokens: 0, totalCostUsd: 0, nodes: [],
      },
      outputs: [],
      error: 'boom',
    }]);
  });

  it('reports a lane the runner gave up on, and keeps what it had done', async () => {
    // A loop that outlasts the runner's limit on waves; the clock skips the pause between them
    vi.useFakeTimers();
    const running = run(
      [provider('openai/gpt-6-luna')],
      [node('p', 'prompt', { text: 'draft' }), node('loop', 'loop', { maxIterations: 5000 }), node('body', 'prompt', { text: 'again' })],
      [edge('p', 'loop'), edge('loop', 'body', 'continue'), edge('body', 'loop')],
    );
    await vi.runAllTimersAsync();
    const [lane] = await running;

    expect(lane.error).toBe('Global iteration limit exceeded');
    expect(lane.stats.nodes.length).toBeGreaterThan(900);
    expect(lane.outputs.find(o => o.nodeId === 'body')?.output).toBe('again');
  });
});
