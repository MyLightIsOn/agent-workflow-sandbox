import { registerNodeExecutor } from '../node-executor';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult } from '../node-executor';
import { previewText } from '@/lib/console/preview';

const CONSOLE_PREVIEW_CHARS = 300;

export const resultExecutor: NodeExecutor = {
  type: 'result',
  async execute(input: NodeExecutionInput): Promise<NodeExecutionResult> {
    const { context, inputs } = input;

    const finalOutput = inputs.length > 0
      ? inputs[inputs.length - 1]
      : '<empty>';

    const finalText = `📦 Final: ${finalOutput}`;

    // The text is usually already in the console, as the output of the node
    // before this one: show the start of it, not the whole thing a second time
    const logText = inputs.length === 0
      ? '⚠️ Result: nothing reached this node.'
      : finalOutput.length > CONSOLE_PREVIEW_CHARS
        ? `📦 Final: ${previewText(finalOutput, CONSOLE_PREVIEW_CHARS)} (${finalOutput.length.toLocaleString('en-US')} characters; full text in the Result node)`
        : finalText;

    context.emitter.emit({ type: 'log:append', message: logText });

    return {
      output: finalText,
      // Nothing to show is not a result: the node says so instead of looking finished
      dataPatch: inputs.length === 0 ? { preview: '', empty: true } : { preview: finalOutput, empty: false },
    };
  },
};

registerNodeExecutor(resultExecutor);
