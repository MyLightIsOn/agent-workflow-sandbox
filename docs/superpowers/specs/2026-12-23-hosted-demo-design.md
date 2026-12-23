# Hosted read-only demo (issue #3)

## Intent

Trying the app today means cloning and installing. A public deployment lets anyone load a template and press Run in mock mode. The hosted site must not offer live model calls: provider keys set at build time are inlined into the browser bundle, keys entered in Settings sit unencrypted in localStorage, and the SQLite file behind History and saved templates needs a persistent disk and has no accounts in front of it. Live mode on a hosted site waits for issue #13.

## Goals

- A build made with `NEXT_PUBLIC_DEMO=1` is the demo. Every other build is unchanged.
- In the demo a visitor can load a built-in template, edit it, import and export JSON, and run it in mock mode.
- The first dialog says this is the demo and that live models are not available, and a "Demo" badge stays in the nav bar.
- README links to the demo at the top.

## Non-goals

- Run history per browser. History is off in the demo.
- Server-side provider calls (#13).

## Anti-goals

- A demo in which a model can be called with anyone's key, by any route: toolbar, properties panel, an imported workflow, or one saved in the browser before the demo flag existed.
- A demo whose first Run fails because a built-in template needs a server key.

## Approaches

1. **Build-time flag (chosen).** One constant read by the UI, the store and the server routes. Local installs never see it.
2. Detect the hostname at run time. Breaks on preview URLs and custom domains, and the server routes cannot use it reliably.
3. A separate demo branch. Drifts from `main`.

## Design

- `lib/demo.ts`: `isDemo()` reads `process.env.NEXT_PUBLIC_DEMO` (`1` or `true`).
- **Enforced in logic, not only hidden:**
  - Store: `setAgentsMode('live')`, `requestLive`, `setSettingsOpen(true)` and `setCompareMode(true)` do nothing. `replaceWorkflow` and `run` set every agent and judge to mock first, so an imported or previously saved live workflow runs in mock. A run is not posted to `/api/runs`.
  - `getApiKey` returns nothing.
  - Web search returns sample results that say they are sample results, without calling the server, so the two built-in templates that search still complete.
  - Every `/api/runs`, `/api/templates` and `/api/search` handler answers 404 "Not available in the demo"; `getDb` refuses to open the database.
- **Hidden:** Settings, the Mock / Live switch (toolbar, agent, judge), Compare, Save as Template, the History nav link, saved templates and "Save Current Workflow" on the Templates page. `/history` shows a short notice.
- **Welcome dialog:** demo wording (mock mode, scripted replies, nothing is sent to a model, link to the repository to run it with real models), under its own storage key so earlier visitors see it once.
- **Docs:** README link, `.env.example`, `CLAUDE.md`, a note in the user guide, a manual test.

## Left to the builder

Wording, the badge's look, how the properties panel says that the mode is fixed.
