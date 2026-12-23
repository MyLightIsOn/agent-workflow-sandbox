import { isPlaceholderKey } from './storage/api-keys';

const BROWSER_KEYS = ['NEXT_PUBLIC_OPENAI_API_KEY', 'NEXT_PUBLIC_ANTHROPIC_API_KEY', 'NEXT_PUBLIC_GOOGLE_API_KEY'];

/**
 * The provider keys a demo build must not be made with: a `NEXT_PUBLIC_` value
 * is written into the JavaScript every visitor downloads, whether or not the
 * app goes on to use it. Empty for any other build. `next.config.ts` stops the
 * build when this names anything.
 */
export function demoBuildProblems(env: Record<string, string | undefined>): string[] {
  if (env.NEXT_PUBLIC_DEMO !== '1' && env.NEXT_PUBLIC_DEMO !== 'true') return [];
  return BROWSER_KEYS.filter(name => !isPlaceholderKey(env[name]));
}
