import { getProvider, syncEndpointProviders } from '../providers';
import { OpenAICompatibleProvider } from '../providers/openai-compatible';
import { getApiKey, removeApiKey, setApiKey } from '../storage/api-keys';
import { saveEndpoints } from '../storage/endpoints';
import { applicableKey, endpointsToSave, type EndpointCard } from './endpoint-form';

/**
 * Stores the endpoints and their keys, and brings the registered providers in step.
 * Saves nothing and returns false while any card is invalid.
 */
export function saveEndpointCards(cards: EndpointCard[]): boolean {
  const endpoints = endpointsToSave(cards);
  if (!endpoints) return false;

  const before = cards.map(({ name }) => ({ key: getApiKey(name), provider: getProvider(name) }));

  const keys = cards.map((card) => applicableKey(card).trim());
  // Replaced keys go first: another tab follows the list, and must not find a new address
  // with the old key
  cards.forEach(({ name }, i) => {
    if (keys[i] !== before[i].key) removeApiKey(name);
  });
  saveEndpoints(endpoints);
  // Every key is written or removed, so a new endpoint never takes over an older one's
  cards.forEach(({ name }, i) => {
    if (keys[i]) setApiKey(name, keys[i]);
    else removeApiKey(name);
  });
  syncEndpointProviders();

  // The sync keeps a provider whose URL is the same, with the models its old key could see
  cards.forEach(({ name }, i) => {
    const provider = getProvider(name);
    const kept = provider !== undefined && provider === before[i].provider;
    if (kept && provider instanceof OpenAICompatibleProvider && keys[i] !== before[i].key) {
      provider.refreshModels(keys[i]).catch(() => {});
    }
  });
  return true;
}
