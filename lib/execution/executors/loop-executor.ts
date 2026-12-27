import { registerNodeExecutor } from '../node-executor';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult } from '../node-executor';
import type { LoopData } from '@/types/loop';
import { shouldBreakLoop } from '../loop-evaluator';
import { isDemo } from '@/lib/demo';
import type { LLMBreakUsage } from '../loop-evaluator';
import { recordModelCall } from '../events';
import { getMockPacing, mockPause } from '../mock-pacing';

/**
 * Removes a stop word that stands on a line of its own at the end of the text
 * (allowing for markdown emphasis and a full stop). A stop word used inside a
 * sentence is left alone.
 */
export function stripStopWord(text: string, keywords: string[] = [], caseSensitive = false): string {
  const lines = text.trimEnd().split('\n');
  const last = lines[lines.length - 1].trim().replace(/^[*_`]+|[*_`.!]+$/g, '');
  const matches = keywords.some(keyword => {
    const word = keyword.trim();
    return word !== '' && (caseSensitive ? last === word : last.toLowerCase() === word.toLowerCase());
  });
  if (!matches || lines.length === 1) return text;
  return lines.slice(0, -1).join('\n').trimEnd();
}

export const loopExecutor: NodeExecutor = {
  type: 'loop',
  async execute(input: NodeExecutionInput): Promise<NodeExecutionResult> {
    const data = input.nodeData as unknown as LoopData;
    const { context, inputs, nodeId } = input;

    const loopInput = inputs.join('\n\n');

    // Number of body passes already started (context.loopIterations is the mutable ref)
    const completedPasses = context.loopIterations[nodeId] || 0;

    const maxIterations = data.maxIterations || 10;
    const reachedMaxIterations = completedPasses >= maxIterations;

    // The store sets every judge to mock in the demo; `isDemo` here is the backstop
    const mockJudge = data.breakCondition?.type === 'llm-judge' && (isDemo() || data.breakCondition.mode === 'mock');

    // A mock judge is asked nothing, but takes a moment where a live one would be deciding
    if (mockJudge && completedPasses > 0 && !reachedMaxIterations) {
      await mockPause((context.pacing ?? getMockPacing()).judgeMs, context);
    }

    // The break condition is checked before every pass, including the first
    let judgeUsage: LLMBreakUsage | undefined;
    // A mock judge never breaks
    const shouldBreak = reachedMaxIterations ||
      (!mockJudge && await shouldBreakLoop(data.breakCondition, loopInput, completedPasses + 1, (usage) => {
        judgeUsage = usage;
      }, (call) => {
        recordModelCall(context.emitter, {
          nodeId,
          nodeName: data.name || 'Loop',
          kind: 'loop-judge',
          model: call.model,
          mode: 'live',
          temperature: call.temperature,
          maxTokens: call.maxTokens,
          messages: call.messages,
          label: `After pass ${completedPasses}`,
        });
      }));

    // tokenData is keyed by node id: the runner lifts it out of the patch for
    // run stats, so the judge's cost counts towards the run total
    const tokenPatch = judgeUsage ? { tokenData: { [nodeId]: judgeUsage } } : {};

    // Record in local map so the runner's scheduling can use fresh state
    context.loopExited[nodeId] = shouldBreak;

    const name = data.name || 'Loop';

    if (shouldBreak) {
      const reason = reachedMaxIterations
        ? `reached max iterations (${maxIterations})`
        : 'break condition met';
      context.emitter.emit({
        type: 'log:append',
        message: `🔁 ${name}: Exiting after ${completedPasses} iteration${completedPasses === 1 ? '' : 's'} (${reason})`,
      });
      return {
        // The stop word is a signal to the loop, not part of the text
        output: data.breakCondition?.type === 'keyword'
          ? stripStopWord(loopInput, data.breakCondition.keywords, data.breakCondition.caseSensitive)
          : loopInput,
        dataPatch: {
          currentIteration: completedPasses,
          executedExit: true,
          exitReason: reachedMaxIterations ? 'max-iterations' : 'break-condition',
          ...tokenPatch,
        },
      };
    }

    const iteration = completedPasses + 1;
    context.loopIterations[nodeId] = iteration;
    context.emitter.emit({
      type: 'log:append',
      message: `🔁 ${name}: Iteration ${iteration} of ${maxIterations} - Continuing${mockJudge ? ' [MOCK judge: no model call]' : ''}`,
    });

    return {
      output: loopInput,
      dataPatch: { currentIteration: iteration, executedExit: false, ...tokenPatch },
    };
  },
};

registerNodeExecutor(loopExecutor);
