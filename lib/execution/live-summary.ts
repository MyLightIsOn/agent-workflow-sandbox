/**
 * What switching agents to live will call and what it costs: the content of
 * the warning shown before the switch.
 */

import type { TypedNode } from '@/types';
import { getProvider } from '@/lib/providers';
import { formatModel, parseModel } from '@/lib/providers/model-id';
import { findModelConfig, hasKnownPrice, needsApiKey } from '@/lib/providers/model-lookup';

export interface LiveModelUse {
  /** "provider/model-id" */
  model: string;
  displayName: string;
  provider: string;
  /** Names of the agents (or judges) that use it */
  usedBy: string[];
  /** USD per million tokens; null when the price is not known */
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
  /** The app has a price for it. False for an endpoint model and for one the provider's list lacks */
  priced: boolean;
  /** A provider of that name is registered */
  providerKnown: boolean;
  /** The provider has an API key (true for one that needs none, false for an unknown one) */
  hasKey: boolean;
}

export interface LiveSummary {
  /** Models the agents being switched will call */
  agentModels: LiveModelUse[];
  /** Models that the LLM judges being switched call (router, loop break condition, Score node) */
  judgeModels: LiveModelUse[];
  /** The largest iteration limit of any loop in the workflow, or 0 without loops */
  maxLoopIterations: number;
  /** Providers that are needed and have no key */
  missingKeys: string[];
  /** Providers that are named and not registered, such as an endpoint that was removed */
  unknownProviders: string[];
}

type Data = Record<string, unknown>;

function describe(model: string, usedBy: string[], hasKey: (provider: string) => boolean): LiveModelUse {
  const parsed = parseModel(model);
  const provider = parsed?.provider ?? model;
  const config = findModelConfig(model);
  const registered = getProvider(provider);
  const priced = hasKnownPrice(model);
  // A free provider's model costs nothing whether or not it is listed
  const perMillion = (listed: number | undefined) =>
    priced ? (registered?.pricing === 'free' ? 0 : listed ?? null) : null;
  return {
    model,
    displayName: config?.displayName ?? parsed?.id ?? model,
    provider,
    usedBy,
    inputPricePerMillion: perMillion(config?.inputPricePerMillion),
    outputPricePerMillion: perMillion(config?.outputPricePerMillion),
    priced,
    providerKnown: registered !== undefined,
    hasKey: registered !== undefined && (!needsApiKey(provider) || hasKey(provider)),
  };
}

/** What the warning shows where a model's price goes */
export function priceLabel(use: LiveModelUse): string {
  if (getProvider(use.provider)?.pricing === 'free') return 'local, free';
  if (use.inputPricePerMillion === null || use.outputPricePerMillion === null) return 'price not known';
  return `$${use.inputPricePerMillion.toFixed(2)} in / $${use.outputPricePerMillion.toFixed(2)} out per 1M tokens`;
}

function group(uses: Array<{ model: string; name: string }>, hasKey: (provider: string) => boolean): LiveModelUse[] {
  const byModel = new Map<string, string[]>();
  for (const { model, name } of uses) byModel.set(model, [...(byModel.get(model) ?? []), name]);
  return [...byModel].map(([model, names]) => describe(model, names, hasKey));
}

/**
 * @param nodeIds the nodes being switched (agents, or routers, loops and Score
 *   nodes with an LLM judge); the whole workflow when omitted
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
      if (typeof data.model === 'string' && parseModel(data.model)) agents.push({ model: data.model, name });
    }

    if (node.type === 'router' && data.strategy === 'llm-judge' && switched) {
      const routes = (data.routes as Array<{ condition?: { model?: string } }> | undefined) ?? [];
      const models = new Set(routes.map((r) => r.condition?.model || (data.judgeModel as string | undefined)));
      for (const model of models) if (model && parseModel(model)) judges.push({ model, name });
    }

    if (node.type === 'score' && data.mode === 'judge' && switched) {
      const model = (data.judge as { model?: string } | undefined)?.model;
      if (model && parseModel(model)) judges.push({ model, name });
    }

    if (node.type === 'loop') {
      maxLoopIterations = Math.max(maxLoopIterations, (data.maxIterations as number) || 10);
      const condition = data.breakCondition as { type?: string; provider?: string; model?: string } | undefined;
      if (condition?.type === 'llm-judge' && condition.provider && condition.model && switched) {
        judges.push({ model: formatModel(condition.provider, condition.model), name });
      }
    }
  }

  const agentModels = group(agents, hasKey);
  const judgeModels = group(judges, hasKey);
  const uses = [...agentModels, ...judgeModels];
  const providersOf = (matching: LiveModelUse[]) => [...new Set(matching.map((m) => m.provider))];
  const missingKeys = providersOf(uses.filter((m) => m.providerKnown && !m.hasKey));
  const unknownProviders = providersOf(uses.filter((m) => !m.providerKnown));

  return { agentModels, judgeModels, maxLoopIterations, missingKeys, unknownProviders };
}
