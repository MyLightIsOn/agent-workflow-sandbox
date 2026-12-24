/**
 * Which model a built-in template or a new agent starts with.
 *
 * Each hosted provider marks one inexpensive model as its default (`isDefault`
 * in pricing.ts), and an endpoint the user added may name one. The model is one
 * the user can call, so that switching a template to live works without
 * choosing models first.
 */

import { getApiKey } from "@/lib/storage/api-keys";
import { listEndpoints, type Endpoint } from "@/lib/storage/endpoints";
import { formatModel } from "./model-id";
import { allModels } from "./pricing";

/** Hosted providers, in the order they are tried when no preference is set */
export const DEFAULT_PROVIDER_ORDER = ["openai", "anthropic", "google"] as const;
export type HostedProvider = (typeof DEFAULT_PROVIDER_ORDER)[number];

const PREFERENCE_KEY = "defaultProvider";

export function isHostedProvider(value: unknown): value is HostedProvider {
  return (DEFAULT_PROVIDER_ORDER as readonly unknown[]).includes(value);
}

/** "provider/model-id" of a provider's default model */
export function defaultModelFor(provider: HostedProvider): string {
  const models = allModels.filter((m) => m.provider === provider);
  const model = models.find((m) => m.isDefault) ?? models[0];
  return formatModel(provider, model.id);
}

/**
 * Picks the default model.
 * 1. The preferred provider, if it is a hosted one with a key, or an endpoint with a default model.
 * 2. Otherwise the first hosted provider with a key, in `DEFAULT_PROVIDER_ORDER`.
 * 3. Otherwise the first endpoint with a default model, in the order given.
 * 4. Otherwise the preferred provider if it is hosted, or the first in the order.
 *    The model is then only a label, since agents start in mock mode.
 */
export function resolveDefaultModel(
  hasKey: (provider: HostedProvider) => boolean,
  preferred?: string | null,
  endpoints: Endpoint[] = [],
): string {
  const hosted = isHostedProvider(preferred) ? preferred : null;
  if (hosted && hasKey(hosted)) return defaultModelFor(hosted);

  const usable = endpoints.filter((e): e is Endpoint & { defaultModel: string } => !!e.defaultModel);
  const chosen = usable.find((e) => e.name === preferred);
  if (chosen) return formatModel(chosen.name, chosen.defaultModel);

  const withKey = DEFAULT_PROVIDER_ORDER.find(hasKey);
  if (withKey) return defaultModelFor(withKey);
  if (usable.length > 0) return formatModel(usable[0].name, usable[0].defaultModel);
  return defaultModelFor(hosted ?? DEFAULT_PROVIDER_ORDER[0]);
}

/**
 * The provider name chosen in Settings (hosted or an endpoint), or null for automatic.
 * It may name an endpoint that is gone: `resolveDefaultModel` ignores it then.
 */
export function getPreferredProvider(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(PREFERENCE_KEY) || null;
}

export function setPreferredProvider(provider: string | null): void {
  if (typeof window === "undefined") return;
  if (provider) localStorage.setItem(PREFERENCE_KEY, provider);
  else localStorage.removeItem(PREFERENCE_KEY);
}

/** The default model for this browser: its keys, endpoints and Settings preference */
export function getDefaultModel(): string {
  return resolveDefaultModel((provider) => getApiKey(provider) !== "", getPreferredProvider(), listEndpoints());
}
