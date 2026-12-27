import { registerNodeExecutor } from '../node-executor';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult } from '../node-executor';
import type { MemoryData } from '@/types/memory';
import { globalMemoryInstance } from '../memory-manager';

export const memoryExecutor: NodeExecutor = {
  type: 'memory',
  async execute(input: NodeExecutionInput): Promise<NodeExecutionResult> {
    const data = input.nodeData as unknown as MemoryData;
    const { context, inputs } = input;

    const memInput = inputs.join('\n\n');

    // Determine correct manager based on scope
    const manager = data.scope === 'global' ? context.globalMemory ?? globalMemoryInstance : context.workflowMemory;

    if (data.mode === 'read') {
      // Output the requested keys (or everything) so downstream nodes can use them
      const all = manager.getAll();
      const wanted = (data.keys ?? []).filter(key => key.trim() !== '');
      const keys = wanted.length > 0 ? wanted : Object.keys(all);
      const found = keys.filter(key => all[key] !== undefined);
      const format = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));
      // A single value is passed through as-is; several are labelled by key
      const output = found.length === 1
        ? format(all[found[0]])
        : found.map(key => `${key}: ${format(all[key])}`).join('\n\n');

      context.emitter.emit({
        type: 'log:append',
        message: `🧠 Memory [${data.name || 'Memory'}]: read ${found.length} of ${keys.length} key(s)`,
      });
      return { output };
    }

    // Try to parse input as JSON; store each key-value pair, otherwise store under node name
    let storedCount = 0;
    try {
      const parsed = JSON.parse(memInput);
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          manager.set(k, v);
          storedCount++;
        }
      } else {
        manager.set(data.name, memInput);
        storedCount = 1;
      }
    } catch {
      manager.set(data.name, memInput);
      storedCount = 1;
    }

    context.emitter.emit({
      type: 'log:append',
      message: `🧠 Memory [${data.name || 'Memory'}]: stored ${storedCount} key(s)`,
    });

    // Reflect stored keys in dataPatch for node data update
    const storedKeys = Object.keys(manager.getAll());

    return {
      output: memInput,
      dataPatch: { keys: storedKeys },
    };
  },
};

registerNodeExecutor(memoryExecutor);
