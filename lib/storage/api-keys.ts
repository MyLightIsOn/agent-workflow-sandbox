import { isDemo } from '../demo';
/**
 * API key storage utilities.
 * Priority: environment variable > localStorage
 * Only the NEXT_PUBLIC_-prefixed variable names below are read; unprefixed names
 * such as OPENAI_API_KEY have no effect. Placeholder values are ignored.
 * Note: Encryption will be added in a future task (Task 6).
 */

/**
 * True for values that are obviously a template placeholder rather than a key,
 * e.g. `sk-...`, `sk-ant-...`, `AI...`, `<your key>`, `your-api-key-here`.
 * Placeholders are treated as "not set" so they neither reach a provider nor
 * lock the Settings field.
 */
export function isPlaceholderKey(value: string | undefined | null): boolean {
  const v = (value ?? '').trim();
  if (v === '') return true;
  return (
    v.includes('...') ||
    v.includes('…') ||
    /^<.*>$/.test(v) ||
    /^x{3,}$/i.test(v) ||
    /your[-_ \w]*key|changeme|placeholder/i.test(v)
  );
}

/** An env value with whitespace trimmed, or '' if it is unset or a placeholder. */
export function cleanEnvValue(value: string | undefined): string {
  return isPlaceholderKey(value) ? '' : (value as string).trim();
}

// Next.js only inlines NEXT_PUBLIC_ vars when accessed as static literals.
// Dynamic bracket access (process.env[varName]) evaluates to undefined in the browser.
const providerEnvKeyMap: Record<string, string> = {
  openai: cleanEnvValue(process.env.NEXT_PUBLIC_OPENAI_API_KEY),
  anthropic: cleanEnvValue(process.env.NEXT_PUBLIC_ANTHROPIC_API_KEY),
  google: cleanEnvValue(process.env.NEXT_PUBLIC_GOOGLE_API_KEY),
  ollama: cleanEnvValue(process.env.NEXT_PUBLIC_OLLAMA_BASE_URL),
};

/**
 * Get the env var value for a provider, if set.
 */
function getEnvApiKey(provider: string): string {
  // Own entries only: an endpoint may be named like something every object inherits
  return Object.hasOwn(providerEnvKeyMap, provider) ? providerEnvKeyMap[provider] : '';
}

/**
 * Returns true if the key for this provider comes from an environment variable.
 */
export function isEnvKey(provider: string): boolean {
  return getEnvApiKey(provider) !== '';
}

/**
 * Retrieve an API key for a specific provider.
 * Checks environment variable first, then falls back to localStorage.
 * @param provider - The provider name (e.g., "openai", "anthropic")
 * @returns The API key string, or empty string if not found
 */
export function getApiKey(provider: string): string {
  // The demo calls no model, whatever is in the build or the browser
  if (isDemo()) return '';
  const envKey = getEnvApiKey(provider);
  if (envKey) return envKey;
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(`apiKey_${provider}`) || '';
}

/**
 * Store an API key for a specific provider in localStorage.
 * @param provider - The provider name (e.g., "openai", "anthropic")
 * @param key - The API key to store
 */
export function setApiKey(provider: string, key: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(`apiKey_${provider}`, key);
}

/**
 * Remove a provider's API key from localStorage.
 * @param provider - The provider name (e.g., "openai", "anthropic")
 */
export function removeApiKey(provider: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(`apiKey_${provider}`);
}
