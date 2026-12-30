import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getNodeExecutor } from '@/lib/execution/node-executor';
import type { ExecutorContext } from '@/lib/execution/node-executor';
import { ExecutionEventEmitter } from '@/lib/execution/events';
import { MemoryManager } from '@/lib/execution/memory-manager';
import { AuditLog } from '@/lib/execution/audit-log';
import { registerProvider, unregisterProvider } from '@/lib/providers/registry';
import type { CompletionParams, ModelProvider } from '@/lib/providers/base';
import { SCORE_JUDGE_MAX_TOKENS } from '@/lib/score/judge';
import type { ModelCall, Score } from '@/types';

import '@/lib/execution/executors/score-executor';

const calls: CompletionParams[] = [];
let reply = '{"score":4,"reason":"Clear."}';
let fail: Error | null = null;
const base = {
  models: [], supportsStreaming: false,
  async complete(params: CompletionParams) {
    calls.push(params);
    if (fail) throw fail;
    return { content: reply, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 }, model: params.model };
  },
  stream() { throw new Error('not used'); },
  async validateApiKey() { return true; },
  calculateCost: () => 0.5,
};
const fake = { ...base, name: 'scorefake', requiresApiKey: false } as unknown as ModelProvider;
const keyed = { ...base, name: 'scorekeyed' } as unknown as ModelProvider;
registerProvider(fake);
registerProvider(keyed);
afterAll(() => { unregisterProvider('scorefake'); unregisterProvider('scorekeyed'); });

beforeEach(() => {
  calls.length = 0;
  reply = '{"score":4,"reason":"Clear."}';
  fail = null;
});
afterEach(() => { vi.unstubAllEnvs(); });

function makeContext(signal?: AbortSignal) {
  const context: ExecutorContext = {
    emitter: new ExecutionEventEmitter(),
    workflowMemory: new MemoryManager('workflow'),
    auditLog: new AuditLog(),
    executionControl: { current: 'running' as const },
    loopIterations: {},
    loopExited: {},
    signal,
  };
  const logs: string[] = [];
  const modelCalls: ModelCall[] = [];
  context.emitter.on('log:append', e => { logs.push(e.message); });
  context.emitter.on('model:call', e => { modelCalls.push(e.call); });
  return { context, logs, modelCalls };
}

const contains = (text: string) => ({ id: 'r1', type: 'contains', text });
const rules = (list: unknown[]) => ({ name: 'Tone', mode: 'rules', rules: list });
const judge = (patch: Record<string, unknown> = {}) => ({
  name: 'Tone',
  mode: 'judge',
  rules: [],
  judge: { model: 'scorefake/judge', rubric: 'Is it clear?', scale: '1-5', passMark: 3, mode: 'live', ...patch },
});

async function run(nodeData: unknown, inputs: string[] = ['A refund is due'], signal?: AbortSignal) {
  const made = makeContext(signal);
  const result = await getNodeExecutor('score')!.execute({
    nodeId: 's1', nodeType: 'score', nodeData: nodeData as Record<string, unknown>, inputs, context: made.context,
  });
  const patch = result.dataPatch as {
    lastScore?: Score; scoreError?: string;
    tokenData?: Record<string, { promptTokens: number; completionTokens: number; costUsd: number }>;
  };
  return { ...made, result, patch };
}

describe('score-executor: rules', () => {
  it('scores a pass and hands the input on unchanged', async () => {
    const { result, patch, logs } = await run(rules([contains('refund')]));

    expect(result.output).toBe('A refund is due');
    expect(patch.lastScore).toEqual({
      nodeId: 's1', nodeName: 'Tone', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'The rule passed',
    });
    expect(patch.scoreError).toBeUndefined();
    expect('scoreError' in patch).toBe(true);
    expect(logs).toEqual(['📏 Tone: Pass. The rule passed']);
  });

  it('scores a fail without failing the node', async () => {
    const { result, patch, logs, modelCalls } = await run(rules([contains('apology')]));

    expect(result.output).toBe('A refund is due');
    expect(patch.lastScore).toMatchObject({ value: 0, passed: false, reason: 'Does not contain "apology"' });
    expect(logs).toEqual(['📏 Tone: Fail. Does not contain "apology"']);
    expect(modelCalls).toEqual([]);
  });

  it('grades several inputs joined by a blank line', async () => {
    const { result, patch } = await run(rules([{ id: 'r', type: 'regex', pattern: '^a\\n\\nb$' }]), ['a', 'b']);

    expect(result.output).toBe('a\n\nb');
    expect(patch.lastScore?.passed).toBe(true);
  });

  it('cuts a reason that is too long to save', async () => {
    const { patch } = await run(rules([contains('y'.repeat(12000))]));
    expect(patch.lastScore?.passed).toBe(false);
    expect(patch.lastScore?.reason).toHaveLength(10000);
  });

  it.each([
    ['a rule of a type that does not exist', rules([{ id: 'r', type: 'sentiment' }]), ['x'], 'Rule 1: Unknown rule'],
    ['a rule that is not an object', rules([null]), ['x'], 'Rule 1: Unknown rule'],
    ['no input', rules([contains('x')]), [], 'No input to score'],
    ['no rules', rules([]), ['x'], 'No rule is set.'],
    ['a rules list that is missing', { name: 'Tone', mode: 'rules' }, ['x'], 'No rule is set.'],
    ['a rule that is not set up', rules([contains('x'), { id: 'r2', type: 'regex', pattern: '(' }]), ['x'], /^Rule 2: Invalid regex/],
  ])('fails the node with %s', async (_name, data, inputs, message) => {
    await expect(run(data, inputs)).rejects.toThrow(message);
  });
});

describe('score-executor: mock judge', () => {
  it('gives a pass on the pass/fail scale without calling a model', async () => {
    const { result, patch, logs, modelCalls } = await run(judge({ scale: 'pass-fail', mode: 'mock' }));

    expect(calls).toHaveLength(0);
    expect(result.output).toBe('A refund is due');
    expect(patch.lastScore).toEqual({
      nodeId: 's1', nodeName: 'Tone', mode: 'judge', scale: 'pass-fail', value: 1, passed: true,
      reason: 'Mock judge: no model was called', model: 'scorefake/judge', mock: true,
    });
    expect(patch.tokenData).toBeUndefined();
    expect(logs).toEqual(['📏 Tone: Pass. Mock judge: no model was called [MOCK judge: no model call]']);
    expect(modelCalls).toHaveLength(1);
    expect(modelCalls[0]).toMatchObject({ nodeId: 's1', kind: 'score-judge', mode: 'mock', model: 'scorefake/judge' });
  });

  it('gives the pass mark on the 1-5 scale', async () => {
    const { patch } = await run(judge({ mode: 'mock', passMark: 4 }));
    expect(patch.lastScore).toMatchObject({ value: 4, passed: true });
  });

  it('gives the score chosen for mock runs', async () => {
    const { patch, logs } = await run(judge({ mode: 'mock', mockValue: 2 }));
    expect(patch.lastScore).toMatchObject({ value: 2, passed: false, mock: true });
    expect(logs[0]).toBe('📏 Tone: 2 / 5 (fail). Mock judge: no model was called [MOCK judge: no model call]');
  });

  it.each([
    ['a mock score off the scale', { mockValue: 0 }, 3],
    ['a mock score that is not a number', { mockValue: 'high' }, 3],
    ['a pass mark off the scale', { passMark: 9 }, 3],
    ['a mock score for the other scale', { scale: 'pass-fail', mockValue: 4 }, 1],
  ])('falls back to the default with %s, as a hand-written file may have', async (_name, patch, value) => {
    const { patch: result } = await run(judge({ mode: 'mock', ...patch }));
    expect(result.lastScore).toMatchObject({ value, passed: true });
  });

  it('is what a judge with no mode set is', async () => {
    const { patch } = await run(judge({ mode: undefined }));
    expect(calls).toHaveLength(0);
    expect(patch.lastScore?.mock).toBe(true);
  });

  it('is what every judge is in the demo', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO', '1');
    const { patch } = await run(judge());
    expect(calls).toHaveLength(0);
    expect(patch.lastScore?.mock).toBe(true);
  });
});

describe('score-executor: live judge', () => {
  it('records the score, the reason, the tokens and the call', async () => {
    const { result, patch, logs, modelCalls } = await run(judge());

    expect(result.output).toBe('A refund is due');
    expect(patch.lastScore).toEqual({
      nodeId: 's1', nodeName: 'Tone', mode: 'judge', scale: '1-5', value: 4, passed: true,
      reason: 'Clear.', model: 'scorefake/judge',
    });
    expect(patch.tokenData).toEqual({ s1: { promptTokens: 10, completionTokens: 5, costUsd: 0.5 } });
    expect(logs).toEqual(['📏 Tone: 4 / 5 (pass). Clear.\n💰 Judge Cost: $0.500000 | Tokens: 15']);
    expect(modelCalls).toHaveLength(1);
    expect(modelCalls[0]).toMatchObject({
      kind: 'score-judge', mode: 'live', temperature: 0, maxTokens: SCORE_JUDGE_MAX_TOKENS,
    });
    expect(modelCalls[0].messages).toEqual(calls[0].messages);
  });

  it('logs a score that came with no reason without a dangling full stop', async () => {
    reply = '{"score":4}';
    const { logs } = await run(judge());
    expect(logs[0].split('\n')[0]).toBe('📏 Tone: 4 / 5 (pass)');
  });

  it('fails a score below the pass mark', async () => {
    const { patch } = await run(judge({ passMark: 5 }));
    expect(patch.lastScore).toMatchObject({ value: 4, passed: false });
  });

  it('uses a pass mark of 3 when none is set', async () => {
    reply = '{"score":3,"reason":"ok"}';
    const { patch } = await run(judge({ passMark: undefined }));
    expect(patch.lastScore?.passed).toBe(true);
  });

  it('gives no score, and still hands the input on, when the call fails', async () => {
    fail = new Error('429 rate limited');
    const { result, patch, logs } = await run(judge());

    expect(result.output).toBe('A refund is due');
    expect(patch.lastScore).toBeUndefined();
    expect('lastScore' in patch).toBe(true);
    expect(patch.scoreError).toBe('429 rate limited');
    expect(logs).toEqual(['⚠️ Tone: Not scored. 429 rate limited']);
  });

  it('gives no score when the reply cannot be read, and still counts its tokens', async () => {
    reply = 'It is fine.';
    const { patch } = await run(judge());

    expect(patch.lastScore).toBeUndefined();
    expect(patch.scoreError).toBe("The judge's reply had no score.");
    expect(patch.tokenData).toEqual({ s1: { promptTokens: 10, completionTokens: 5, costUsd: 0.5 } });
  });

  it('shows what a reply it could not read cost', async () => {
    reply = 'It is fine.';
    const { logs } = await run(judge());
    expect(logs).toEqual(["⚠️ Tone: Not scored. The judge's reply had no score.\n💰 Judge Cost: $0.500000 | Tokens: 15"]);
  });

  it('does not cut a long reason through the middle of an emoji', async () => {
    reply = JSON.stringify({ score: 4, reason: 'x'.repeat(9999) + '👍 and more' });
    const { patch } = await run(judge());
    expect(patch.lastScore?.reason).toBe('x'.repeat(9999));
  });

  it.each([
    ['a missing key', judge({ model: 'scorekeyed/judge' }), 'No API key found for provider "scorekeyed"'],
    ['an unknown provider', judge({ model: 'nobody/judge' }), /nobody/],
    ['no rubric', judge({ rubric: '  ' }), 'No rubric is set.'],
    ['judge settings that are missing', { name: 'Tone', mode: 'judge' }, 'No rubric is set.'],
  ])('fails the node with %s', async (_name, data, message) => {
    await expect(run(data)).rejects.toThrow(message);
  });

  it('ends with the run when it is cancelled, without a "Not scored" line', async () => {
    const controller = new AbortController();
    controller.abort();
    fail = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
    const made = makeContext(controller.signal);

    await expect(getNodeExecutor('score')!.execute({
      nodeId: 's1', nodeType: 'score', nodeData: judge() as Record<string, unknown>, inputs: ['x'], context: made.context,
    })).rejects.toThrow();
    expect(made.logs).toEqual([]);
  });

  it('cuts a reason that is too long to save', async () => {
    reply = JSON.stringify({ score: 4, reason: 'x'.repeat(12000) });
    const { patch } = await run(judge());
    expect(patch.lastScore?.reason).toHaveLength(10000);
  });
});
