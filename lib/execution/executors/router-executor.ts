import { registerNodeExecutor } from '../node-executor';
import type { NodeExecutor, NodeExecutionInput, NodeExecutionResult } from '../node-executor';
import { isLLMJudgeCondition, type RouterData } from '@/types/router';
import { isDemo } from '@/lib/demo';
import { evaluateRoutes } from '../route-evaluator';
import type { LLMJudgeResult } from '../route-evaluator';
import { recordModelCall } from '../events';
import { getMockPacing, mockPause } from '../mock-pacing';

export const routerExecutor: NodeExecutor = {
  type: 'router',
  async execute(input: NodeExecutionInput): Promise<NodeExecutionResult> {
    const data = input.nodeData as unknown as RouterData;
    const { context, inputs, nodeId } = input;

    if (inputs.length === 0) {
      throw new Error('No input to router');
    }

    const routerInput = inputs.join('\n\n');

    // The judge is asked about each route until one matches, so add the calls up
    let llmJudgeResult: LLMJudgeResult | undefined;

    // A mock judge makes no model call: it takes the route chosen for mock runs
    // The store sets every judge to mock in the demo; this is the backstop. A route
    // with a judge condition calls its model whatever the router's strategy says
    const mockJudge = isDemo()
      ? data.strategy === 'llm-judge' || !!data.routes?.some(r => isLLMJudgeCondition(r.condition))
      : data.strategy === 'llm-judge' && data.judgeMode === 'mock';
    const mockRouteId = !mockJudge
      ? null
      : data.mockRoute === 'default' && data.defaultRoute
        ? null
        : (data.routes?.find(r => r.id === data.mockRoute) ?? data.routes?.[0])?.id ?? null;

    // No model to wait for, but a judge that answers in no time does not look like one
    if (mockJudge) await mockPause((context.pacing ?? getMockPacing()).judgeMs, context);

    const selectedRouteId = mockJudge ? mockRouteId : await evaluateRoutes(routerInput, data, (result) => {
      llmJudgeResult = llmJudgeResult
        ? {
            cost: llmJudgeResult.cost + result.cost,
            tokens: llmJudgeResult.tokens + result.tokens,
            promptTokens: llmJudgeResult.promptTokens + result.promptTokens,
            completionTokens: llmJudgeResult.completionTokens + result.completionTokens,
            decision: result.decision,
          }
        : result;
    }, (call) => {
      recordModelCall(context.emitter, {
        nodeId,
        nodeName: data.name || 'Router',
        kind: 'router-judge',
        model: call.model,
        mode: 'live',
        temperature: call.temperature,
        maxTokens: call.maxTokens,
        messages: call.messages,
        label: `Route "${call.routeLabel}"`,
      });
    });

    let executedRoute: string;

    if (selectedRouteId) {
      executedRoute = selectedRouteId;
      const selectedRoute = data.routes?.find(r => r.id === selectedRouteId);
      let logMessage = `🔀 ${data.name || 'Router'}: Routed to "${selectedRoute?.label || 'Unknown'}"${mockJudge ? ' [MOCK judge: no model call]' : ''}`;
      if (llmJudgeResult) {
        logMessage += `\n💰 LLM Judge Cost: $${llmJudgeResult.cost.toFixed(6)} | Tokens: ${llmJudgeResult.tokens} | Decision: "${llmJudgeResult.decision}"`;
      }
      context.emitter.emit({ type: 'log:append', message: logMessage });
    } else if (data.defaultRoute) {
      executedRoute = 'default';
      let logMessage = mockJudge
        ? `🔀 ${data.name || 'Router'}: Routed to the default route [MOCK judge: no model call]`
        : `⚠️ ${data.name || 'Router'}: No routes matched, using default route`;
      if (llmJudgeResult) {
        logMessage += `\n💰 LLM Judge Cost: $${llmJudgeResult.cost.toFixed(6)} | Tokens: ${llmJudgeResult.tokens}`;
      }
      context.emitter.emit({ type: 'log:append', message: logMessage });
    } else {
      throw new Error(
        `Router "${data.name || 'Router'}": No routes matched and no default route configured. ` +
        `Either add a default route or adjust route conditions to match the input.`
      );
    }

    const routeLabel = executedRoute === 'default'
      ? 'Default'
      : data.routes?.find(r => r.id === executedRoute)?.label || 'Unknown';
    const judge: LLMJudgeResult | undefined = llmJudgeResult;
    context.auditLog.log({
      nodeId,
      nodeName: data.name || 'Router',
      type: 'router-decision',
      beforeContent: routerInput,
      metadata: {
        strategy: data.strategy,
        route: routeLabel,
        routeId: executedRoute,
        ...(judge ? { judgeModel: data.judgeModel, judgeDecision: judge.decision } : {}),
        ...(mockJudge ? { judgeMode: 'mock' } : {}),
      },
    });

    // tokenData is keyed by node id: the runner lifts it out of the patch for
    // run stats, so the judge's cost counts towards the run total
    const dataPatch: Record<string, unknown> = { executedRoute };
    if (llmJudgeResult) {
      dataPatch.tokenData = {
        [nodeId]: {
          promptTokens: llmJudgeResult.promptTokens,
          completionTokens: llmJudgeResult.completionTokens,
          costUsd: llmJudgeResult.cost,
        },
      };
    }

    return { output: routerInput, dataPatch };
  },
};

registerNodeExecutor(routerExecutor);
