# agent-workflow-sandbox

A visual editor for building multi-agent AI workflows, running them, and testing how they behave across models and inputs.

**[Try the demo](https://agent-workflow-sandbox.vercel.app)** in your browser: load a template and press Run. The [About page](https://agent-workflow-sandbox.vercel.app/about) shows what it does first. The demo runs in mock mode only, so no model is called, and it has no Settings, Compare Mode, batch runs or run history. To use those, run it on your own machine as described below.

![The editor with a workflow that has just run](docs/screenshot.png)

You drag nodes onto a canvas, connect them, and press Run. Agents call OpenAI, Anthropic, Google AI, a local Ollama model or any OpenAI-compatible server. Without any API keys, every agent runs in mock mode, so you can try the whole thing for free.

This is a personal project. Apart from the mock-mode demo, it runs on your own machine and is not a hosted product.

## What it does

- **Eleven node types.** Prompt, Document, Chunker, Agent, Tool, Score, Router, Loop, Memory, Human Review and Result.
- **Scoring.** A Score node grades an output by rules (contains, regex, valid JSON, length) or by an LLM judge with a rubric, and the score is saved with the run.
- **Any model.** Type any model ID, or add OpenAI-compatible endpoints such as OpenRouter, LM Studio or vLLM.
- **Parallel runs.** Nodes that do not depend on each other run at the same time. Routers pick a branch and loops repeat a section.
- **Compare Mode.** Run one workflow against up to four models and read the outputs side by side, with a word or sentence diff when there are two. A finished compare run is saved to History, where you can rate each model's output and mark the one you prefer. History counts those wins per model over time.
- **Batch runs.** Run one workflow over a CSV of up to 200 rows, see a cost estimate before you start, and export the results.
- **Mock or live.** Switch every agent at once. Before going live, the app lists the models it will call and their prices.
- **See what each model got.** After a run, an agent shows the exact messages it sent. An audit trail records router decisions, human reviews and memory writes.
- **Real tools.** Web search through Brave, HTTP requests, and JavaScript run in the browser with WebContainers.
- **Human review.** Pause a run until one or more reviewers approve, reject or edit the content.
- **Run history.** Every run is saved to a local SQLite file with its outputs, cost and status. You can rate runs, export them and restore their workflow.
- **Saved workflows.** The canvas saves itself in your browser as you work, and every edit can be undone, including Clear.
- **Templates.** Eleven built-in workflows to start from, plus any you save.

## Quick start

You need Node.js 24 (the version in `.nvmrc`; 20 or later should work) and pnpm.

```bash
git clone https://github.com/MyLightIsOn/agent-workflow-sandbox.git
cd agent-workflow-sandbox
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000), go to **Templates**, load one, and press **Run**.

Run history and templates are stored in `data/runs.db`, which is created on first use. `better-sqlite3` is a native module that pnpm builds during install. If the History page fails with "Could not locate the bindings file", or with "compiled against a different Node.js version" after you switch Node versions, run `pnpm rebuild better-sqlite3`.

## Running real models

Click **Settings** in the toolbar and paste a key for any provider you want to use, then set the **Mock / Live** switch next to Run to **Live**. You can also set the mode on one agent at a time in its properties panel. Keys are kept in your browser's `localStorage` and are only sent to the provider they belong to. Ollama needs no key. For other servers, add an [OpenAI-compatible endpoint](docs/guide/api-keys.md#openai-compatible-endpoints) in Settings.

You can also put keys in `.env.local`. Copy `.env.example` to get the exact variable names. The [API keys guide](docs/guide/api-keys.md) has the details.

## Documentation

The user guide is in the app under **Docs**, and the same pages are in [`docs/guide`](docs/guide):

- [Using the canvas](docs/guide/canvas.md)
- [Node types](docs/guide/nodes.md)
- [Workflow templates](docs/guide/templates.md)
- [Compare Mode](docs/guide/compare.md)
- [Batch runs](docs/guide/batch-runs.md)
- [Run history and stats](docs/guide/history.md)
- [API keys](docs/guide/api-keys.md)

## Development

```bash
pnpm test        # unit tests (Vitest)
pnpm typecheck   # TypeScript
pnpm lint        # ESLint
pnpm build       # production build
```

Built with Next.js 16, React 19, TypeScript, React Flow (`@xyflow/react`), Tailwind CSS 4, Zustand and SQLite through `better-sqlite3`.

[`CLAUDE.md`](CLAUDE.md) describes the architecture, and lists the `CLAUDE.md` files that go into detail for one area each (the runner, providers, the store and so on). [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md) has manual test scenarios.

## Limits

- Workflows are saved in the browser you built them in, not on the server. Export a workflow as JSON to move it or keep a copy.
- API keys are stored unencrypted in the browser, and keys from `.env.local` are built into the browser bundle. Only use it on a machine you trust.
- There are no user accounts. Run history lives in a file on the machine running the app.
- The Database tool returns mock data.

## Roadmap

The plan is in the pinned [Roadmap issue](https://github.com/MyLightIsOn/agent-workflow-sandbox/issues/14). Next up, in rough order:

- **Evaluation:** a scoring node, prompt versioning, expected outputs in datasets, repeated runs.
- **More realistic workflows:** agents that call tools, retrieval for the RAG template, real database connections.
- **Trust:** send provider calls through the server so keys stay out of the browser.

## Contributing

Bug reports and ideas are welcome as issues. Please open an issue before starting on a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
