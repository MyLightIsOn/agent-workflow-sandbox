/**
 * What switching agents to live will call and what it costs: the content of
 * the warning shown before the switch.
 */

import type { TypedNode } from '@/types';
import { getProvider } from '@/lib/providers';
import { parseModel } from '@/lib/providers/model-id';
import { allModels } from '@/lib/providers/pricing';

export interface LiveModelUse {
  /** "provider/model-id" */
  model: string;
  displayName: string;
  provider: string;
  /** Names of the agents (or judges) that use it */
  usedBy: string[];
  /** USD per million tokens; null for a model the app has no price for */
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
  /** The model is in the app's list (a retired model named by an old workflow is not) */
  listed: boolean;
  /** The provider has an API key (always true for one that needs none) */
  hasKey: boolean;
}

export interface LiveSummary {
  /** Models the agents being switched will call */
  agentModels: LiveModelUse[];
  /** Models that the LLM judges being switched call (router, loop break condition) */
  judgeModels: LiveModelUse[];
  /** The largest iteration limit of any loop in the workflow, or 0 without loops */
  maxLoopIterations: number;
  /** Providers that are needed and have no key */
  missingKeys: string[];
}

type Data = Record<string, unknown>;

function describe(model: string, usedBy: string[], hasKey: (provider: string) => boolean): LiveModelUse {
  const parsed = parseModel(model);
  const provider = parsed?.provider ?? model;
  const id = parsed?.id;
  const config = allModels.find((m) => m.provider === provider && m.id === id);
  const registered = getProvider(provider);
  return {
    model,
    displayName: config?.displayName ?? id ?? model,
    provider,
    usedBy,
    inputPricePerMillion: config?.inputPricePerMillion ?? null,
    outputPricePerMillion: config?.outputPricePerMillion ?? null,
    listed: registered?.pricing === 'free' || config !== undefined,
    hasKey: registered?.requiresApiKey === false || hasKey(provider),
  };
}

function group(uses: Array<{ model: string; name: string }>, hasKey: (provider: string) => boolean): LiveModelUse[] {
  const byModel = new Map<string, string[]>();
  for (const { model, name } of uses) byModel.set(model, [...(byModel.get(model) ?? []), name]);
  return [...byModel].map(([model, names]) => describe(model, names, hasKey));
}

/**
 * @param nodeIds the nodes being switched (agents, or routers and loops with
 *   an LLM judge); the whole workflow when omitted
 */
export function summarizeLive(
  nodes: TypedNode[],
  hasKey: (provider: string) => boolean,
  nodeIds?: string[],
): LiveSummary {
  const agents: Array<{ model: string; name: string }> = [];
  const judges: Array<{ model: string; name: string }> = [];
  let maxLoopIterations = 0;

  for (const node of nodes) {
    const data = node.data as Data;
    const name = (data.name as string) || node.type || node.id;
    const switched = !nodeIds || nodeIds.includes(node.id);

    if (node.type === 'agent' && switched) {
      if (typeof data.model === 'string' && data.model.includes('/')) agents.push({ model: data.model, name });
    }

    if (node.type === 'router' && data.strategy === 'llm-judge' && switched) {
      const routes = (data.routes as Array<{ condition?: { model?: string } }> | undefined) ?? [];
      const models = new Set(routes.map((r) => r.condition?.model || (data.judgeModel as string | undefined)));
      for (const model of models) if (model && model.includes('/')) judges.push({ model, name });
    }

    if (node.type === 'loop') {
      maxLoopIterations = Math.max(maxLoopIterations, (data.maxIterations as number) || 10);
      const condition = data.breakCondition as { type?: string; provider?: string; model?: string } | undefined;
      if (condition?.type === 'llm-judge' && condition.provider && condition.model && switched) {
        judges.push({ model: `${condition.provider}/${condition.model}`, name });
      }
    }
  }

  const agentModels = group(agents, hasKey);
  const judgeModels = group(judges, hasKey);
  const missingKeys = [...new Set([...agentModels, ...judgeModels].filter((m) => !m.hasKey).map((m) => m.provider))];

  return { agentModels, judgeModels, maxLoopIterations, missingKeys };
}
