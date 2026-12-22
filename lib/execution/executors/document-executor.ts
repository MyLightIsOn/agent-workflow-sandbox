import { registerNodeExecutor } from '../node-executor';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult } from '../node-executor';
import type { DocumentData } from '@/types/document';

export const documentExecutor: NodeExecutor = {
  type: 'document',
  async execute(input: NodeExecutionInput): Promise<NodeExecutionResult> {
    const data = input.nodeData as DocumentData;
    const content = data.content || '';
    const name = data.name || 'Document';
    const fileName = data.fileName || 'No file';

    // Running on would send an empty document downstream, where a live agent
    // is paid to read nothing
    if (!content.trim()) {
      throw new Error(
        data.fileName
          ? `"${data.fileName}" has no text in it. Upload a different file, then retry.`
          : 'No file uploaded. Add a file in the properties panel, then retry.',
      );
    }
    input.context.emitter.emit({
      type: 'log:append',
      message: `📄 ${name}: ${fileName} (${content.length} chars)`,
    });
    return { output: content };
  },
};

registerNodeExecutor(documentExecutor);
