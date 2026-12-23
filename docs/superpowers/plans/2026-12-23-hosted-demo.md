# Hosted read-only demo: implementation plan

**Spec:** `docs/superpowers/specs/2026-12-23-hosted-demo-design.md`

**Global constraints:** nothing changes unless `NEXT_PUBLIC_DEMO` is `1` or `true`. Theme colours only. Each logic change starts with a failing test.

**Review focus:** every way a model call or a server write could still happen in a demo build (import, restore from browser storage, undo/redo, compare, direct API requests); a build with the flag off behaving exactly as before.

1. **Flag and logic** (`lib/demo.ts`, store, `getApiKey`, web search, `getDb`). Tests: `tests/lib/demo.test.ts`, additions to the store, api-keys and tools tests, with `vi.stubEnv`.
2. **Server routes.** `demoBlocked()` at the top of every handler; route tests for one handler per file.
3. **UI.** Nav badge and History link, toolbar, agent and judge mode controls, Templates page, History page, welcome dialog. Checked in a browser against a build made with the flag.
4. **Docs.** README, `.env.example`, `CLAUDE.md`, guide, testing guide.
