// lib/execution/mock-responses.ts
// Scripted replies for agents in mock mode.

/** Line that separates one scripted reply from the next in the properties panel */
export const MOCK_RESPONSE_SEPARATOR = '---';

const SEPARATOR_LINE = /^\s*---\s*$/m;

/** Text from the properties panel → list of replies. Empty entries are dropped. */
export function parseMockResponses(text: string): string[] {
  return text
    .split(SEPARATOR_LINE)
    .map(entry => entry.trim())
    .filter(Boolean);
}

/** List of replies → text for the properties panel. */
export function formatMockResponses(responses: string[] | undefined): string {
  return (responses ?? []).join(`\n${MOCK_RESPONSE_SEPARATOR}\n`);
}

/**
 * The scripted reply for an agent's Nth call in a run (0-based), or undefined
 * when the agent has no script. Calls beyond the end repeat the last entry, so
 * a loop that runs longer than its script keeps the final answer.
 */
export function pickMockResponse(responses: string[] | undefined, callIndex: number): string | undefined {
  const usable = (responses ?? []).filter(r => typeof r === 'string' && r.trim() !== '');
  if (usable.length === 0) return undefined;
  return usable[Math.min(Math.max(callIndex, 0), usable.length - 1)];
}
