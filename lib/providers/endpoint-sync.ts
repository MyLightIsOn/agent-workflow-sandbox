/**
 * Keeps the registry in step with the endpoints in browser storage: one
 * `OpenAICompatibleProvider` each. Every other provider is left as it is.
 */

import { getApiKey } from '../storage/api-keys';
import { listEndpoints } from '../storage/endpoints';
import { OpenAICompatibleProvider } from './openai-compatible';
import { providers, registerProvider, unregisterProvider } from './registry';

/** Makes the registry match storage. Returns the names now registered as endpoints */
export function syncEndpointProviders(): string[] {
  const endpoints = listEndpoints();
  const stored = new Set(endpoints.map((e) => e.name));
  for (const [name, provider] of providers) {
    if (provider instanceof OpenAICompatibleProvider && !stored.has(name)) unregisterProvider(name);
  }

  const registered: string[] = [];
  for (const endpoint of endpoints) {
    const current = providers.get(endpoint.name);
    if (current && !(current instanceof OpenAICompatibleProvider)) continue;
    registered.push(endpoint.name);
    // An unchanged one is kept, with the model list it has fetched
    if (current?.baseUrl === endpoint.baseUrl) continue;

    const provider = new OpenAICompatibleProvider(endpoint);
    registerProvider(provider);
    // In the background: a server that is off leaves the model list empty
    provider.refreshModels(getApiKey(endpoint.name)).catch(() => {});
  }
  return registered;
}
