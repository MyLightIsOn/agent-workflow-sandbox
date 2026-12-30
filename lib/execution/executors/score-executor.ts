import { registerNodeExecutor } from '../node-executor';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult } from '../node-executor';
import { recordModelCall } from '../events';
import { getMockPacing, mockPause } from '../mock-pacing';
import { isDemo } from '@/lib/demo';
import { formatScore, passedAt } from '@/lib/score/format';
import {
  callScoreJudge, scoreJudgeMessages, ScoreSetupError,
  SCORE_JUDGE_MAX_TOKENS, SCORE_JUDGE_TEMPERATURE, type ScoreJudgeUsage,
} from '@/lib/score/judge';
import { evaluateRules, ruleProblem } from '@/lib/score/rules';
import { MAX_REASON, type Score, type ScoreData, type ScoreScale } from '@/types/score';

const MOCK_REASON = 'Mock judge: no model was called';
const DEFAULT_PASS_MARK = 3;

/** A reason short enough to save, never cut through the middle of a character such as an emoji */
function cutReason(reason: string): string {
  if (reason.length <= MAX_REASON) return reason;
  const lastUnit = reason.charCodeAt(MAX_REASON - 1);
  const splitsPair = lastUnit >= 0xd800 && lastUnit <= 0xdbff;
  return reason.slice(0, splitsPair ? MAX_REASON - 1 : MAX_REASON);
}

/** What a live judge's call cost, as a second console line */
const costLine = (usage: ScoreJudgeUsage | undefined): string =>
  usage ? `\n💰 Judge Cost: $${usage.costUsd.toFixed(6)} | Tokens: ${usage.promptTokens + usage.completionTokens}` : '';

/** Whether a value is one this scale has: 0 or 1, or a whole number from 1 to 5 */
const onScale = (value: unknown, scale: ScoreScale): value is number =>
  Number.isInteger(value) && (scale === 'pass-fail' ? value === 0 || value === 1 : (value as number) >= 1 && (value as number) <= 5);

/**
 * Grades the text that reaches it and hands that text on unchanged. The score is
 * a measurement: a fail completes the node like a pass does. A live judge that
 * fails or gives a reply with no readable score leaves the node completed with no
 * score at all, so a fault in the grader never costs the output it was grading
 */
export const scoreExecutor: NodeExecutor = {
  type: 'score',
  async execute({ nodeId, nodeData, inputs, context }: NodeExecutionInput): Promise<NodeExecutionResult> {
    // A node from a hand-written file may lack any of its settings
    const data = nodeData as Partial<ScoreData>;
    const name = data.name || 'Score';

    if (inputs.length === 0) throw new Error('No input to score');
    const input = inputs.join('\n\n');
    const output = (patch: Record<string, unknown>): NodeExecutionResult => ({ output: input, dataPatch: patch });
    const scored = (given: Score, logSuffix = '', tokenData?: Record<string, ScoreJudgeUsage>) => {
      // A longer reason would be refused when the run is saved, and the run with it
      const score = { ...given, reason: cutReason(given.reason) };
      const shown = score.scale === '1-5'
        ? `${formatScore(score)} (${score.passed ? 'pass' : 'fail'})`
        : formatScore(score);
      context.emitter.emit({ type: 'log:append', message: `📏 ${name}: ${shown}${score.reason ? `. ${score.reason}` : ''}${logSuffix}` });
      // Both fields every time: this run's result replaces the last one's
      return output({ lastScore: score, scoreError: undefined, ...(tokenData ? { tokenData } : {}) });
    };

    if (data.mode !== 'judge') {
      const rules = Array.isArray(data.rules) ? data.rules : [];
      if (rules.length === 0) throw new Error('No rule is set.');
      rules.forEach((rule, index) => {
        const problem = ruleProblem(rule);
        if (problem) throw new Error(`Rule ${index + 1}: ${problem}`);
      });
      const { passed, reason } = evaluateRules(input, rules);
      return scored({ nodeId, nodeName: name, mode: 'rules', scale: 'pass-fail', value: passed ? 1 : 0, passed, reason });
    }

    const judge = data.judge;
    if (!judge || !judge.rubric?.trim()) throw new Error('No rubric is set.');
    const scale = judge.scale === '1-5' ? '1-5' : 'pass-fail';
    // A hand-written file may hold a pass mark or a mock score that is not on the scale
    const passMark = onScale(judge.passMark, '1-5') ? judge.passMark : DEFAULT_PASS_MARK;
    // The store sets every judge to mock in the demo; this is the backstop
    const mock = isDemo() || judge.mode !== 'live';
    const judged = (value: number, reason: string): Score => ({
      nodeId, nodeName: name, mode: 'judge', scale, value,
      passed: passedAt(scale, value, passMark),
      reason,
      model: judge.model,
      ...(mock ? { mock: true } : {}),
    });

    recordModelCall(context.emitter, {
      nodeId,
      nodeName: name,
      kind: 'score-judge',
      model: judge.model,
      mode: mock ? 'mock' : 'live',
      temperature: SCORE_JUDGE_TEMPERATURE,
      maxTokens: SCORE_JUDGE_MAX_TOKENS,
      messages: scoreJudgeMessages({ rubric: judge.rubric, scale }, input),
    });

    if (mock) {
      // No model to wait for, but a judge that answers in no time does not look like one
      await mockPause((context.pacing ?? getMockPacing()).judgeMs, context);
      const value = onScale(judge.mockValue, scale) ? judge.mockValue : scale === 'pass-fail' ? 1 : passMark;
      return scored(judged(value, MOCK_REASON), ' [MOCK judge: no model call]');
    }

    let usage: ScoreJudgeUsage | undefined;
    // tokenData is keyed by node id: the runner lifts it out of the patch for run stats
    const tokenData = () => (usage ? { [nodeId]: usage } : undefined);
    try {
      const { value, reason } = await callScoreJudge({
        settings: { ...judge, scale },
        input,
        signal: context.signal,
        onUsage: (reported) => { usage = reported; },
      });
      return scored(judged(value, reason), costLine(usage), tokenData());
    } catch (error) {
      // A judge that cannot be called as set up fails the node, and a cancelled run is not the judge's failure
      const cancelled = context.signal?.aborted || context.executionControl.current === 'cancelled'
        || (error instanceof Error && error.name === 'AbortError');
      if (error instanceof ScoreSetupError || cancelled) throw error;

      const message = error instanceof Error ? error.message : String(error);
      context.emitter.emit({ type: 'log:append', message: `⚠️ ${name}: Not scored. ${message}${costLine(usage)}` });
      const tokens = tokenData();
      return output({ lastScore: undefined, scoreError: message, ...(tokens ? { tokenData: tokens } : {}) });
    }
  },
};

registerNodeExecutor(scoreExecutor);
