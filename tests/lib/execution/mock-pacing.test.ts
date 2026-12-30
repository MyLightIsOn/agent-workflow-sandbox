import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DEFAULT_MOCK_PACING, getMockPacing, mockPause, pacedAsPlainNode, setMockPacing, typingFrames, type MockPacing,
} from '@/lib/execution/mock-pacing';
import { getNodeExecutor } from '@/lib/execution/node-executor';
import type { ExecutorContext } from '@/lib/execution/node-executor';
import { ExecutionEventEmitter } from '@/lib/execution/events';
import { MemoryManager } from '@/lib/execution/memory-manager';
import { AuditLog } from '@/lib/execution/audit-log';
import '@/lib/execution/executors/agent-executor';
import '@/lib/execution/executors/router-executor';
import '@/lib/execution/executors/loop-executor';
import { runParallel } from '@/lib/execution/parallel-runner';
import type { TypedNode } from '@/types';

const PACING: MockPacing = { thinkMs: 500, streamMs: 1000, tickMs: 50, judgeMs: 300, nodeMs: 400 };

function makeContext(overrides?: Partial<ExecutorContext>): ExecutorContext {
  return {
    emitter: new ExecutionEventEmitter(),
    workflowMemory: new MemoryManager('workflow'),
    auditLog: new AuditLog(),
    executionControl: { current: 'running' as const },
    loopIterations: {},
    loopExited: {},
    ...overrides,
  };
}

/** The console as the store keeps it: one line per log id, replaced by updates */
function consoleOf(context: ExecutorContext) {
  const lines: { id?: string; message: string }[] = [];
  context.emitter.on('log:append', e => { lines.push({ id: e.id, message: e.message }); });
  context.emitter.on('log:update', e => {
    const line = lines.find(l => l.id === e.id);
    if (line) line.message = e.message;
  });
  return { lines, last: () => lines.at(-1)?.message ?? '' };
}

const REPLY = 'The quick brown fox jumps over the lazy dog, again and again, until the words run out.';

const runAgent = (context: ExecutorContext, data: Record<string, unknown> = {}) =>
  getNodeExecutor('agent')!.execute({
    nodeId: 'n1',
    nodeType: 'agent',
    nodeData: { name: 'Writer', mode: 'mock', model: 'openai/gpt-6-luna', prompt: 'Write', mockResponses: [REPLY], streaming: true, ...data },
    inputs: [],
    context,
  } as never);

beforeEach(() => {
  vi.useFakeTimers();
  setMockPacing(PACING);
});

afterEach(() => {
  // What tests/setup.ts sets for every other test
  setMockPacing({ thinkMs: 0, streamMs: 0, judgeMs: 0, nodeMs: 0 });
  vi.useRealTimers();
});

describe('mock pacing settings', () => {
  it('starts from defaults that make a run visible', () => {
    expect(DEFAULT_MOCK_PACING.thinkMs).toBeGreaterThan(0);
    expect(DEFAULT_MOCK_PACING.streamMs).toBeGreaterThan(0);
    expect(DEFAULT_MOCK_PACING.judgeMs).toBeGreaterThan(0);
    expect(DEFAULT_MOCK_PACING.nodeMs).toBe(600);
  });

  it('changes only what it is given', () => {
    setMockPacing({ thinkMs: 5 });
    expect(getMockPacing()).toEqual({ ...PACING, thinkMs: 5 });
  });
});

describe('typingFrames', () => {
  it('ends on the whole reply and only ever grows', () => {
    const frames = typingFrames(REPLY, PACING);
    expect(frames.at(-1)).toBe(REPLY);
    expect(frames.length).toBeGreaterThan(3);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].startsWith(frames[i - 1])).toBe(true);
      expect(frames[i].length).toBeGreaterThan(frames[i - 1].length);
    }
  });

  it('never takes longer than the cap, however long the reply', () => {
    const frames = typingFrames('word '.repeat(5000), PACING);
    expect(frames.length).toBeLessThanOrEqual(PACING.streamMs / PACING.tickMs);
  });

  it('shows a short reply in fewer steps than a long one', () => {
    expect(typingFrames('Yes.', PACING).length).toBeLessThan(typingFrames(REPLY, PACING).length);
  });

  it('is one frame when typing is off', () => {
    expect(typingFrames(REPLY, { ...PACING, streamMs: 0 })).toEqual([REPLY]);
  });

  it('handles an empty reply', () => {
    expect(typingFrames('', PACING)).toEqual(['']);
  });
});

describe('a mock agent with pacing', () => {
  it('waits, types the reply out with a cursor, and ends on the reply alone', async () => {
    const context = makeContext();
    const log = consoleOf(context);
    const running = runAgent(context);

    await vi.advanceTimersByTimeAsync(PACING.thinkMs - 1);
    expect(log.lines).toHaveLength(1);
    expect(log.last()).toContain('[MOCK]');
    expect(log.last()).not.toContain('quick');

    await vi.advanceTimersByTimeAsync(PACING.tickMs * 3);
    expect(log.last()).toContain('The quick');
    expect(log.last()).not.toContain('run out');
    expect(log.last().endsWith('▌')).toBe(true);

    await vi.advanceTimersByTimeAsync(PACING.streamMs + PACING.tickMs);
    const result = await running;
    expect(result.output).toBe(REPLY);
    expect(log.lines).toHaveLength(1);
    expect(log.last()).toBe(`🤖 Writer (openai/gpt-6-luna) [MOCK]\n${REPLY}`);
  });

  it('shows the reply whole when the agent does not stream', async () => {
    const context = makeContext();
    const log = consoleOf(context);
    const running = runAgent(context, { streaming: false });

    await vi.advanceTimersByTimeAsync(PACING.thinkMs + PACING.tickMs * 3);
    expect(log.last()).not.toContain('quick');
    expect(log.last()).not.toContain('▌');

    await vi.advanceTimersByTimeAsync(PACING.streamMs);
    await running;
    expect(log.last()).toBe(`🤖 Writer (openai/gpt-6-luna) [MOCK]\n${REPLY}`);
  });

  it('stops at once when the run is cancelled', async () => {
    const abort = new AbortController();
    const context = makeContext({ signal: abort.signal });
    const running = runAgent(context);
    const outcome = running.then(() => 'finished', (error: Error) => error.message);

    await vi.advanceTimersByTimeAsync(PACING.thinkMs + PACING.tickMs * 2);
    abort.abort();
    await vi.advanceTimersByTimeAsync(0);

    expect(await outcome).toBe('Execution cancelled');
    expect(context.workflowMemory.get('anything')).toBeUndefined();
  });

  it('stores the reply in memory only once it is complete', async () => {
    const context = makeContext();
    const running = runAgent(context, { memoryWrite: 'draft' });

    await vi.advanceTimersByTimeAsync(PACING.thinkMs + PACING.tickMs * 2);
    expect(context.workflowMemory.get('draft')).toBeUndefined();

    await vi.advanceTimersByTimeAsync(PACING.streamMs + PACING.tickMs);
    await running;
    expect(context.workflowMemory.get('draft')).toBe(REPLY);
  });

  it('replies in one step, with no timers, when pacing is off', async () => {
    setMockPacing({ thinkMs: 0, streamMs: 0, judgeMs: 0, nodeMs: 0 });
    const context = makeContext();
    const log = consoleOf(context);

    const result = await runAgent(context);

    expect(result.output).toBe(REPLY);
    expect(log.lines).toHaveLength(1);
    expect(log.last()).toBe(`🤖 Writer (openai/gpt-6-luna) [MOCK]\n${REPLY}`);
  });
});

describe('mockPause', () => {
  it('resolves after the time given', async () => {
    let done = false;
    void mockPause(200, makeContext()).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(199);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it('refuses to start in a cancelled run', async () => {
    const context = makeContext({ executionControl: { current: 'cancelled' } });
    await expect(mockPause(200, context)).rejects.toThrow('Execution cancelled');
  });
});

describe('a mock LLM judge with pacing', () => {
  it('takes a moment before the router picks its route', async () => {
    const context = makeContext();
    let done = false;
    const running = getNodeExecutor('router')!.execute({
      nodeId: 'r1',
      nodeType: 'router',
      nodeData: { name: 'Judge', strategy: 'llm-judge', judgeMode: 'mock', routes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
      inputs: ['hello'],
      context,
    } as never).then(result => { done = true; return result; });

    await vi.advanceTimersByTimeAsync(PACING.judgeMs - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await running).dataPatch).toMatchObject({ executedRoute: 'a' });
  });

  const runLoop = (context: ExecutorContext) => {
    let done = false;
    const running = getNodeExecutor('loop')!.execute({
      nodeId: 'l1',
      nodeType: 'loop',
      nodeData: { name: 'Refine', maxIterations: 3, breakCondition: { type: 'llm-judge', mode: 'mock' } },
      inputs: ['draft'],
      context,
    } as never).then(result => { done = true; return result; });
    return { running, done: () => done };
  };

  it('takes a moment when a loop asks it after a pass', async () => {
    const loop = runLoop(makeContext({ loopIterations: { l1: 1 } }));

    await vi.advanceTimersByTimeAsync(PACING.judgeMs - 1);
    expect(loop.done()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await loop.running;
    expect(loop.done()).toBe(true);
  });

  it('does not hold up a loop before its first pass, when there is nothing to judge', async () => {
    const loop = runLoop(makeContext());
    await vi.advanceTimersByTimeAsync(0);
    expect(loop.done()).toBe(true);
  });
});

describe('a node that calls no model', () => {
  it('is every node except an agent and a router or loop with an LLM judge', () => {
    expect(pacedAsPlainNode('prompt', {})).toBe(true);
    expect(pacedAsPlainNode('result', {})).toBe(true);
    expect(pacedAsPlainNode('tool', {})).toBe(true);
    expect(pacedAsPlainNode('router', { strategy: 'keyword' })).toBe(true);
    expect(pacedAsPlainNode('loop', { breakCondition: { type: 'keyword' } })).toBe(true);
    expect(pacedAsPlainNode('agent', {})).toBe(false);
    expect(pacedAsPlainNode('router', { strategy: 'llm-judge' })).toBe(false);
    expect(pacedAsPlainNode('loop', { breakCondition: { type: 'llm-judge' } })).toBe(false);
    expect(pacedAsPlainNode('score', { mode: 'rules' })).toBe(true);
    expect(pacedAsPlainNode('score', { mode: 'judge' })).toBe(false);
  });

  const graph = () => {
    const node = (id: string, type: string, data: Record<string, unknown>) =>
      ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);
    return {
      nodes: [node('in', 'prompt', { text: 'hello' }), node('out', 'result', {})],
      edges: [{ id: 'in-out', source: 'in', target: 'out' }],
    };
  };
  const engine = () => ({
    emitter: new ExecutionEventEmitter(),
    control: { current: 'running' as const },
    errorRecovery: { current: null },
    reviewDecision: { current: null },
  });

  it('stays running for a moment in a run', async () => {
    const e = engine();
    const completed: string[] = [];
    e.emitter.on('node:complete', event => { completed.push(event.nodeId); });
    const { nodes, edges } = graph();
    const running = runParallel(nodes, edges, e as never);

    await vi.advanceTimersByTimeAsync(PACING.nodeMs - 1);
    expect(completed).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(completed).toEqual(['in']);

    await vi.advanceTimersByTimeAsync(5000);
    await running;
    expect(completed).toEqual(['in', 'out']);
  });

  it('stops waiting when the run is cancelled', async () => {
    const e = engine();
    const completed: string[] = [];
    e.emitter.on('node:complete', event => { completed.push(event.nodeId); });
    const { nodes, edges } = graph();
    const running = runParallel(nodes, edges, e as never);

    await vi.advanceTimersByTimeAsync(PACING.nodeMs / 2);
    (e.control as { current: string }).current = 'cancelled';
    await vi.advanceTimersByTimeAsync(5000);
    await running;
    expect(completed).toEqual([]);
  });
});
