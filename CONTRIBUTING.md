# Contributing

This is a personal project that I maintain in my spare time.

- **Bug reports and ideas** are welcome. Open an issue.
- **Pull requests:** please open an issue first and wait for a reply before you write code. I may not have time to review a change I was not expecting, and I would not want you to waste the work.
- Small fixes to typos and docs can go straight to a pull request.

Replies can take a while.

## Setup

You need Node.js 24 (the version in `.nvmrc`; 20 or later should work) and pnpm.

```bash
git clone https://github.com/MyLightIsOn/agent-workflow-sandbox.git
cd agent-workflow-sandbox
pnpm install
pnpm dev        # http://localhost:3000
```

No API keys are needed. Agents run in mock mode without them. To run live models, copy `.env.example` to `.env.local` and fill in the keys you want.

`better-sqlite3` is a native module that pnpm builds on install. If you see "Could not locate the bindings file", or "compiled against a different Node.js version" after switching Node versions, run `pnpm rebuild better-sqlite3`.

## Before you open a pull request

```bash
pnpm test
pnpm typecheck
pnpm lint
```

All three run in CI on every pull request.

- Add or update tests in `tests/` for changes to `lib/`.
- Use the theme colours from `app/globals.css`, not raw Tailwind palette classes.
- Start commit messages with `feat:`, `fix:`, `docs:`, `test:`, `refactor:` or `chore:`.

## Where things are

```
app/          pages and API routes
components/   React components
lib/          execution engine, providers, tools, storage
types/        node data types
tests/        unit tests (Vitest)
docs/guide/   the user guide, also shown in the app under Docs
```

[`CLAUDE.md`](CLAUDE.md) explains the architecture, including how to add a node type. Adding a provider is in [`lib/providers/CLAUDE.md`](lib/providers/CLAUDE.md), and the other areas have a `CLAUDE.md` of their own, listed in the root one. Built-in templates are in `lib/templates/built-in.ts`.

## Licence

By contributing you agree that your work is released under the [MIT licence](LICENSE).
