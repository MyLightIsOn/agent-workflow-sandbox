/**
 * True in a build made for the public demo site (`NEXT_PUBLIC_DEMO=1`): mock
 * mode only, no Settings, no run history, no saved templates. The name is
 * written out in full so Next.js inlines it into the browser bundle.
 */
export function isDemo(): boolean {
  const value = process.env.NEXT_PUBLIC_DEMO;
  return value === '1' || value === 'true';
}

/** Where the demo sends people who want live models */
export const REPO_URL = 'https://github.com/MyLightIsOn/agent-workflow-sandbox';
