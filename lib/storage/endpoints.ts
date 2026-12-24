import { isDemo } from '../demo';
import { removeApiKey } from './api-keys';

/**
 * OpenAI-compatible endpoints the user added (OpenRouter, LM Studio, vLLM),
 * kept in localStorage. An endpoint's name is the provider prefix in a model
 * string (`name/model-id`). Keys are not in this list: they are stored with
 * `setApiKey(name, key)` from `./api-keys`.
 */
export interface Endpoint {
  name: string;
  baseUrl: string;
  defaultModel?: string;
}

export const RESERVED_PROVIDER_NAMES = ['openai', 'anthropic', 'google', 'ollama'] as const;

const STORAGE_KEY = 'endpoints';

/** null when the name is acceptable; otherwise the message to show under the field */
export function endpointNameProblem(name: string, otherNames: string[]): string | null {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(name)) {
    return 'Use up to 32 lowercase letters, digits and hyphens, starting with a letter.';
  }
  if ((RESERVED_PROVIDER_NAMES as readonly string[]).includes(name)) {
    return `"${name}" is the name of a built-in provider.`;
  }
  if (otherNames.includes(name)) return `Another endpoint is already named "${name}".`;
  return null;
}

/** The URL without a trailing slash, or null when it is not an http(s) URL */
export function normalizeBaseUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    new URL(trimmed);
  } catch {
    return null;
  }
  return trimmed.replace(/\/+$/, '');
}

function toEndpoint(name: string, baseUrl: string, defaultModel: unknown): Endpoint {
  const model = typeof defaultModel === 'string' ? defaultModel.trim() : '';
  return model ? { name, baseUrl, defaultModel: model } : { name, baseUrl };
}

/** The stored entries that are valid. Of two with one name, the first counts */
function readStored(): Endpoint[] {
  if (typeof window === 'undefined') return [];
  let stored: unknown;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];

  const endpoints: Endpoint[] = [];
  for (const entry of stored) {
    const { name, baseUrl, defaultModel } = (entry ?? {}) as Record<string, unknown>;
    if (typeof name !== 'string' || typeof baseUrl !== 'string') continue;
    const url = normalizeBaseUrl(baseUrl);
    if (url === null || endpointNameProblem(name, endpoints.map((e) => e.name)) !== null) continue;
    endpoints.push(toEndpoint(name, url, defaultModel));
  }
  return endpoints;
}

/** Stored endpoints that are valid. [] on the server, in the demo, and for corrupt storage */
export function listEndpoints(): Endpoint[] {
  return isDemo() ? [] : readStored();
}

/** Replaces the list. Removes the stored key of every endpoint that is no longer in it */
export function saveEndpoints(endpoints: Endpoint[]): void {
  if (typeof window === 'undefined') return;
  const previous = readStored();
  // Field by field, so nothing else on the object (a key from a form) is stored
  const next = endpoints.map((e) => toEndpoint(e.name, e.baseUrl, e.defaultModel));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));

  const kept = new Set(next.map((e) => e.name));
  for (const { name } of previous) {
    if (!kept.has(name)) removeApiKey(name);
  }
}
