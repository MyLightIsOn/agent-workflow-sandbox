import { registerNodeExecutor } from '../node-executor';
import { isDemo } from '@/lib/demo';
import { getMockPacing, mockPause, typingFrames, typingMs } from '../mock-pacing';
import { pickMockResponse } from '../mock-responses';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult, ExecutorContext } from '../node-executor';
import type { AgentData } from '@/types/agent';
import { getProvider } from '@/lib/providers';
import { getApiKey } from '@/lib/storage/api-keys';
import { MALFORMED_MODEL_MESSAGE, parseModel } from '@/lib/providers/model-id';
import { needsApiKey, unknownProviderMessage } from '@/lib/providers/model-lookup';
import type { Message, ModelProvider, TokenUsage } from '@/lib/providers/base';
import { createLogId, recordModelCall } from '../events';
import { globalMemoryInstance } from '../memory-manager';

const INPUT_PLACEHOLDER = /\{\{\s*input\s*\}\}/g;

function formatMemoryValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** Values for the agent's "Read Keys". Workflow memory wins over global memory. */
function readMemory(keys: string[] | undefined, context: ExecutorContext): string[] {
  return (keys ?? [])
    .map(key => key.trim())
    .filter(Boolean)
    .flatMap(key => {
      const value = context.workflowMemory.get(key) ?? (context.globalMemory ?? globalMemoryInstance).get(key);
      return value === undefined ? [] : [`${key}: ${formatMemoryValue(value)}`];
    });
}

/**
 * Builds the conversation for an agent.
 *
 * A system prompt, when the agent has one, goes first as the system message.
 * Upstream outputs replace every `{{input}}` in the prompt. A prompt without the
 * placeholder gets them as a separate "Context:" message instead, so the model
 * always sees its inputs exactly once.
 */
export function buildMessages(agentData: AgentData, inputs: string[], memory: string[] = []): Message[] {
  const messages: Message[] = [];
  const joinedInputs = inputs.join('\n\n---\n\n');
  const prompt = agentData.prompt ?? '';
  const usesPlaceholder = INPUT_PLACEHOLDER.test(prompt);
  INPUT_PLACEHOLDER.lastIndex = 0;

  const systemPrompt = agentData.systemPrompt?.trim();
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  if (memory.length > 0) {
    messages.push({ role: 'user', content: `Memory:\n\n${memory.join('\n')}` });
  }
  if (inputs.length > 0 && !usesPlaceholder) {
    messages.push({ role: 'user', content: `Context:\n\n${joinedInputs}` });
  }
  if (prompt) {
    messages.push({
      role: 'user',
      content: usesPlaceholder ? prompt.replace(INPUT_PLACEHOLDER, () => joinedInputs) : prompt,
    });
  }
  return messages;
}

/** An unknown model must not turn a successful call into a failed node. */
function safeCost(provider: ModelProvider, modelId: string, usage: TokenUsage): number {
  try {
    const cost = provider.calculateCost(modelId, usage);
    return Number.isFinite(cost) ? cost : 0;
  } catch {
    return 0;
  }
}

/** Stores the agent's output under its "Write Key", if it has one. */
function writeMemory(data: AgentData, nodeId: string, output: string, context: ExecutorContext): void {
  const key = data.memoryWrite?.trim();
  if (!key) return;
  context.workflowMemory.set(key, output);
  context.auditLog.log({
    nodeId,
    nodeName: data.name || 'Agent',
    type: 'memory-write',
    afterContent: output,
    metadata: { key },
  });
}

export const agentExecutor: NodeExecutor = {
  type: 'agent',
  async execute(input: NodeExecutionInput): Promise<NodeExecutionResult> {
    const data = input.nodeData as AgentData;
    const { context, inputs, nodeId } = input;
    // The store sets every agent to mock in the demo; this is the backstop
    const mode = isDemo() ? 'mock' : data.mode || 'mock';
    const agentName = data.name || 'Agent';
    const modelStr = context.options?.providerOverride ?? data.model ?? 'model';

    // Assembled in mock mode too, so the input can be inspected without a key
    const messages = buildMessages(data, inputs, readMemory(data.memoryRead, context));
    recordModelCall(context.emitter, {
      nodeId,
      nodeName: agentName,
      kind: 'agent',
      model: modelStr,
      mode,
      temperature: data.temperature,
      maxTokens: data.maxTokens,
      messages,
    });

    if (mode === 'mock') {
      const callIndex = context.mockCalls?.[nodeId] ?? 0;
      if (context.mockCalls) context.mockCalls[nodeId] = callIndex + 1;
      const output = pickMockResponse(data.mockResponses, callIndex)
        ?? (isDemo()
          ? `[Mock reply from ${agentName}: no model was called. Add scripted replies in this agent's properties.]`
          : `[Mock reply from ${agentName}: no model was called. Add scripted replies in this agent's properties, or switch to Live for a real answer.]`);
      const header = `🤖 ${agentName} (${modelStr}) [MOCK]`;
      const pacing = context.pacing ?? getMockPacing();
      if (pacing.thinkMs <= 0 && pacing.streamMs <= 0) {
        writeMemory(data, nodeId, output, context);
        context.emitter.emit({ type: 'log:append', message: `${header}\n${output}` });
        return { output };
      }

      // Paced like a live call, so the run can be watched: a wait, then the
      // reply typed out if the agent streams, or shown whole if it does not
      const logId = createLogId(nodeId);
      context.emitter.emit({ type: 'log:append', id: logId, message: `${header}\n⏳ Scripted reply on its way...` });
      await mockPause(pacing.thinkMs, context);
      if (data.streaming) {
        const frames = typingFrames(output, pacing);
        for (const frame of frames.slice(0, -1)) {
          context.emitter.emit({ type: 'log:update', id: logId, message: `${header}\n${frame}▌` });
          await mockPause(pacing.tickMs, context);
        }
      } else {
        await mockPause(typingMs(output, pacing), context);
      }
      context.emitter.emit({ type: 'log:update', id: logId, message: `${header}\n${output}` });
      writeMemory(data, nodeId, output, context);
      return { output };
    }

    // Live mode: call real LLM provider
    const resolvedModel = context.options?.providerOverride ?? data.model;
    const parsed = parseModel(resolvedModel ?? '');
    if (!parsed) {
      throw new Error(MALFORMED_MODEL_MESSAGE);
    }

    const { provider: providerName, id: modelId } = parsed;
    const provider = getProvider(providerName);
    if (!provider) {
      throw new Error(unknownProviderMessage(providerName));
    }

    const apiKey = getApiKey(providerName);
    if (!apiKey && needsApiKey(providerName)) {
      throw new Error(`No API key found for provider "${providerName}"`);
    }

    const logId = createLogId(nodeId);
    const signal = context.signal;
    const streaming = data.streaming || false;

    if (streaming && provider.supportsStreaming) {
      let accumulatedOutput = '';

      // Emit initial log entry
      context.emitter.emit({
        type: 'log:append',
        id: logId,
        message: `🤖 ${agentName} (${modelStr})\n⏳ Streaming...`,
      });

      const streamIterator = provider.stream({
        model: modelId,
        messages,
        temperature: data.temperature,
        maxTokens: data.maxTokens,
        apiKey,
        signal,
      });

      const stream = {
        [Symbol.asyncIterator]() {
          return streamIterator;
        },
      };

      let tokenData: { promptTokens: number; completionTokens: number; costUsd: number } | undefined;

      for await (const chunk of stream) {
        if (context.executionControl.current === 'cancelled' || signal?.aborted) {
          throw new Error('Execution cancelled');
        }

        accumulatedOutput += chunk.delta;

        context.emitter.emit({
          type: 'log:update',
          id: logId,
          message: `🤖 ${agentName} (${modelStr})\n${accumulatedOutput}${chunk.done ? '' : '▌'}`,
        });

        if (chunk.done && chunk.usage) {
          const cost = safeCost(provider, modelId, chunk.usage);
          context.emitter.emit({
            type: 'log:update',
            id: logId,
            message: `🤖 ${agentName} (${modelStr})\n${accumulatedOutput}\n💰 Cost: $${cost.toFixed(6)} | Tokens: ${chunk.usage.totalTokens}`,
          });
          tokenData = {
            promptTokens: chunk.usage.inputTokens ?? 0,
            completionTokens: chunk.usage.outputTokens ?? 0,
            costUsd: cost,
          };
        }
      }

      // A stream that ends without a final usage chunk still has to lose its cursor
      if (!tokenData) {
        context.emitter.emit({
          type: 'log:update',
          id: logId,
          message: `🤖 ${agentName} (${modelStr})\n${accumulatedOutput}`,
        });
      }

      writeMemory(data, nodeId, accumulatedOutput, context);

      // tokenData is keyed by node id: the runner lifts it out of the patch for
      // per-node stats instead of merging it into node.data.
      const dataPatch: Record<string, unknown> = {};
      if (tokenData) {
        dataPatch.tokenData = { [nodeId]: tokenData };
      }

      return { output: accumulatedOutput, dataPatch };
    } else {
      // Non-streaming mode
      context.emitter.emit({
        type: 'log:append',
        id: logId,
        message: `🤖 ${agentName} (${modelStr})\n⏳ Waiting for response...`,
      });

      const response = await provider.complete({
        model: modelId,
        messages,
        temperature: data.temperature,
        maxTokens: data.maxTokens,
        apiKey,
        signal,
      });

      const cost = safeCost(provider, modelId, response.usage);
      const logText = `🤖 ${agentName} (${modelStr})\n${response.content}\n💰 Cost: $${cost.toFixed(6)} | Tokens: ${response.usage.totalTokens}`;

      context.emitter.emit({ type: 'log:update', id: logId, message: logText });

      writeMemory(data, nodeId, response.content, context);

      const tokenData = {
        promptTokens: response.usage.inputTokens ?? 0,
        completionTokens: response.usage.outputTokens ?? 0,
        costUsd: cost,
      };

      return {
        output: response.content,
        dataPatch: { tokenData: { [nodeId]: tokenData } },
      };
    }
  },
};

registerNodeExecutor(agentExecutor);
