import { registerNodeExecutor } from '../node-executor';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult } from '../node-executor';
import type { LoopData } from '@/types/loop';
import { shouldBreakLoop } from '../loop-evaluator';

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

    // The break condition is checked before every pass, including the first
    const shouldBreak = reachedMaxIterations ||
      await shouldBreakLoop(data.breakCondition, loopInput, completedPasses + 1);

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
        output: loopInput,
        dataPatch: { currentIteration: completedPasses, executedExit: true },
      };
    }

    const iteration = completedPasses + 1;
    context.loopIterations[nodeId] = iteration;
    context.emitter.emit({
      type: 'log:append',
      message: `🔁 ${name}: Iteration ${iteration} of ${maxIterations} - Continuing`,
    });

    return {
      output: loopInput,
      dataPatch: { currentIteration: iteration, executedExit: false },
    };
  },
};

registerNodeExecutor(loopExecutor);
