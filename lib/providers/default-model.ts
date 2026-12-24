/**
 * Which model a built-in template or a new agent starts with.
 *
 * Each hosted provider marks one inexpensive model as its default (`isDefault`
 * in pricing.ts). The provider is the one the user has a key for, so that
 * switching a template to live works without choosing models first.
 */

import { getApiKey } from "@/lib/storage/api-keys";
import { parseModel } from "./model-id";
import { allModels } from "./pricing";

/** Hosted providers, in the order they are tried when no preference is set */
export const DEFAULT_PROVIDER_ORDER = ["openai", "anthropic", "google"] as const;
export type HostedProvider = (typeof DEFAULT_PROVIDER_ORDER)[number];

const PREFERENCE_KEY = "defaultProvider";

function isHostedProvider(value: unknown): value is HostedProvider {
  return (DEFAULT_PROVIDER_ORDER as readonly unknown[]).includes(value);
}

/** "provider/model-id" of a provider's default model */
export function defaultModelFor(provider: HostedProvider): string {
  const models = allModels.filter((m) => m.provider === provider);
  const model = models.find((m) => m.isDefault) ?? models[0];
  return `${provider}/${model.id}`;
}

/**
 * Picks the default model.
 * - The preferred provider wins if it has a key.
 * - Otherwise the first provider with a key, in `DEFAULT_PROVIDER_ORDER`.
 * - With no keys at all: the preferred provider, or the first in the order.
 *   The model is then only a label, since agents start in mock mode.
 */
export function resolveDefaultModel(
  hasKey: (provider: HostedProvider) => boolean,
  preferred?: HostedProvider | null,
): string {
  if (preferred && hasKey(preferred)) return defaultModelFor(preferred);
  const withKey = DEFAULT_PROVIDER_ORDER.find(hasKey);
  return defaultModelFor(withKey ?? preferred ?? DEFAULT_PROVIDER_ORDER[0]);
}

/** The provider chosen in Settings, or null for "first provider with a key" */
export function getPreferredProvider(): HostedProvider | null {
  if (typeof window === "undefined") return null;
  const stored = localStorage.getItem(PREFERENCE_KEY);
  return isHostedProvider(stored) ? stored : null;
}

export function setPreferredProvider(provider: HostedProvider | null): void {
  if (typeof window === "undefined") return;
  if (provider) localStorage.setItem(PREFERENCE_KEY, provider);
  else localStorage.removeItem(PREFERENCE_KEY);
}

/** The default model for this browser: its keys and its Settings preference */
export function getDefaultModel(): string {
  return resolveDefaultModel((provider) => getApiKey(provider) !== "", getPreferredProvider());
}

/** Whether a "provider/model-id" names a model the app lists (any Ollama model counts) */
export function isListedModel(model: string): boolean {
  const parsed = parseModel(model);
  if (!parsed) return false;
  return parsed.provider === "ollama" || allModels.some((m) => m.provider === parsed.provider && m.id === parsed.id);
}
