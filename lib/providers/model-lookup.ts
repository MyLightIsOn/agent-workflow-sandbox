/**
 * What the registry knows about a provider or a "provider/model-id" string.
 * Only registered providers are seen: import '@/lib/providers' for the built-in ones.
 */

import type { ModelConfig } from './base';
import { parseModel } from './model-id';
import { getProvider } from './registry';

export function unknownProviderMessage(provider: string): string {
  return `No provider called \`${provider}\`. Add it as an endpoint in Settings.`;
}

/** False when the provider is not registered: no key would make it work */
export function needsApiKey(provider: string): boolean {
  const found = getProvider(provider);
  return found !== undefined && found.requiresApiKey !== false;
}

/** The entry in the provider's model list, or undefined if the model is not listed */
export function findModelConfig(model: string): ModelConfig | undefined {
  const parsed = parseModel(model);
  if (!parsed) return undefined;
  return getProvider(parsed.provider)?.models.find((m) => m.id === parsed.id);
}

/**
 * True for a listed model that rejects a temperature, so its provider leaves it out.
 * Goes by the provider: an endpoint may serve a model with the same ID and send one.
 */
export function hasFixedTemperature(model: string): boolean {
  return findModelConfig(model)?.fixedTemperature === true;
}

export function hasKnownPrice(model: string): boolean {
  const parsed = parseModel(model);
  const provider = parsed && getProvider(parsed.provider);
  if (!provider) return false;
  if (provider.pricing === 'free') return true;
  if (provider.pricing === 'unknown') return false;
  return findModelConfig(model) !== undefined;
}
