# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

agent-workflow-sandbox is a visual, node-based editor for designing, executing, and evaluating multi-agent AI workflows. Built with Next.js (App Router, Turbopack), React, TypeScript, React Flow (`@xyflow/react`), Zustand, Tailwind CSS 4 with shadcn/ui, and SQLite through `better-sqlite3`; `package.json` has the versions. Most components are client components (`"use client"`); modules in `lib/` are server-safe.

The project was previously named `dnd-ai-prototype` and then `inference-sandbox`; a local checkout directory may still carry one of those names, but the package, repository and app are `agent-workflow-sandbox`.

## Common Commands

### Development
```bash
pnpm install          # Install dependencies
pnpm dev             # Start development server with Turbopack (localhost:3000)
pnpm build           # Build for production with Turbopack
pnpm start           # Start production server
pnpm lint            # Run ESLint
pnpm typecheck       # Run TypeScript type checking
```

### Testing

```bash
pnpm test          # run unit tests (Vitest)
pnpm test:watch    # watch mode
pnpm typecheck     # TypeScript type check
```

Unit tests live in `tests/`. Manual test scenarios are in `docs/TESTING_GUIDE.md`.

The user guide lives in `docs/guide/*.md` and is shown in the app at `/docs`. `README.md` is the short landing page and links to it. To add a guide page, add the file and an entry in `GUIDES` (`lib/docs/guides.ts`); link between pages by file name (`nodes.md#memory`) so the links work on GitHub and in the app. `tests/lib/docs/guides.test.ts` checks the list, the links and the images. Screenshots are PNGs in `docs/guide/images/`, written as `![alt text](images/name.png)` so they show on GitHub and at `/docs` (served by the static route `app/docs/images/[file]`); retake one when the screen it shows changes, with mock mode and no real keys or run history on screen.

### Environment

Copy `.env.example` to `.env.local`. All values are optional; without keys, agents run in mock mode. The app reads exactly these names:

- `NEXT_PUBLIC_OPENAI_API_KEY`, `NEXT_PUBLIC_ANTHROPIC_API_KEY`, `NEXT_PUBLIC_GOOGLE_API_KEY`: LLM keys, read in the browser (the `NEXT_PUBLIC_` prefix is required; they are inlined into the client bundle)
- `NEXT_PUBLIC_OLLAMA_BASE_URL`: optional, defaults to `http://localhost:11434`
- `BRAVE_API_KEY`: server-side only, used by the web-search tool route
- `NEXT_PUBLIC_DEMO`: `1` only in the build for the public demo site (see below)

A key from the environment takes priority over one saved in Settings. Placeholder values from the template are ignored.

### Demo build

A build made with `NEXT_PUBLIC_DEMO=1` is the public, read-only demo: mock mode only, no Settings, Compare, run history or saved templates. `isDemo()` (`lib/demo.ts`) is the one check, and the rules are enforced below the UI, so hiding a control is never the only thing in the way: the store refuses to go live, open Settings or enter Compare, sets a workflow to mock when it is opened and again when it runs, and posts no run; `getApiKey` returns nothing; web search returns labelled sample results; every API route answers 404 through `demoBlocked()` (`lib/demo-guard.ts`) and `getDb` throws. The rating bar, the ratings download (`lib/annotation/api.ts`), the copy of old ratings (`lib/annotation/copy-local.ts`) and the compare save (`lib/store/compare-run.ts`) make no request, and the four routes for ratings and the preferred lane answer 404 like the rest. A new API route needs the `demoBlocked()` lines, and a new way to call a model or reach the server needs a rule here and a test in `tests/lib/demo.test.ts`. The welcome dialog and a "Demo" badge in the nav say which site this is. The agent executor also treats every agent as mock, and Ollama's model discovery is skipped. No OpenAI-compatible endpoint is listed or registered in the demo (`listEndpoints` returns nothing), and browser storage is not watched for them. The router and loop executors likewise treat every LLM judge as mock in the demo. Set the variable on the hosted project only, at build time (it is inlined, so setting it only at run time gives a full UI over blocked routes), and never together with a provider key: `next.config.ts` stops such a build (`demoBuildProblems` in `lib/demo-build-check.ts`), because a `NEXT_PUBLIC_` key is in the bundle whether or not the app uses it.

`better-sqlite3` is a native module, so pnpm has to be allowed to run its install script: `allowBuilds` in `pnpm-workspace.yaml` for pnpm 11 and later (which stops an install over a build script that is neither allowed nor denied there), `pnpm.onlyBuiltDependencies` in `package.json` for older versions. The build is tied to the Node version: the project uses Node 24 (`.nvmrc`, which CI reads), and after switching Node versions run `pnpm rebuild better-sqlite3` or the API routes fail with `ERR_DLOPEN_FAILED`.

## Architecture

### Core Execution Model

The application uses a **DAG (Directed Acyclic Graph) execution model**:

1. **Topological Sorting** (`lib/topoSort.ts`): Before execution, nodes are sorted topologically to ensure dependencies execute before dependents. Loop back-edges (body → loop) are set aside first. Any other cycle stops the run before it starts: every node in the cycle is marked `error` and the console names them. Edges that point at missing nodes are ignored with a warning.

2. **Parallel Execution** (`lib/execution/parallel-runner.ts`): The runner executes in waves. Each wave runs every node whose dependencies are satisfied, concurrently; for a plain DAG the waves are the levels from `lib/execution/levels.ts`. Router decisions and loop iterations are resolved wave by wave, so only the selected branch is scheduled and loop bodies re-run. Each node:
   - Gathers outputs from all incoming edges (dependencies)
   - Processes its logic (agent, tool, router, loop, etc.)
   - Stores its output for downstream nodes
   - Updates UI logs in real-time

3. **Data Flow**: Node outputs are passed via the `nodeOutputs` map, keyed by node ID. When a node executes, it receives concatenated inputs from all parent nodes.

### Node Types

The system has 11 node types (see `lib/node-types/built-in/`):

- **Prompt**: Input node providing initial text/instructions
- **Document**: File upload node (PDF, TXT, MD, code files, up to 10 MB) with automatic text extraction (`pdfjs-dist` for PDFs). A Document node with no text fails, so a live agent downstream is not paid to read nothing
- **Chunker**: Splits document content into chunks (fixed size with overlap, or semantic at sentence boundaries), joined by a `---CHUNK---` line
- **Agent**: Executes LLM prompts with any `provider/model-id` (OpenAI, Anthropic, Google AI, Ollama, or an OpenAI-compatible endpoint)
- **Tool**: Executes real integrations — Web Search (Brave API), HTTP requests, JavaScript code (WebContainers), mock Database queries
- **Score**: Grades the text that reaches it by rules (contains, regex, valid JSON, length) or by an LLM judge with a rubric, and passes the text on unchanged
- **Router**: Conditional branching — keyword, sentiment, LLM-as-Judge, or JSON-field strategies
- **Loop**: Iterates a workflow section up to N times; supports keyword or LLM-judge break conditions
- **Memory**: Reads/writes named keys in workflow-scoped or global memory (`MemoryManager`)
- **Human Review**: Pauses execution for manual approval — single or multi-reviewer, approve/reject or edit-and-approve modes
- **Result**: Terminal node that displays final workflow output

All node types include an `executionState` field ('idle' | 'executing' | 'completed' | 'error') and optional `executionError` for error handling. On the canvas these are a neutral outline, dashes that travel around it (purple for an agent, yellow for any other node), a green one and a red one.

### State

Global state is one Zustand store, `useWorkflowStore` (`lib/store/workflow-store.ts`): the graph, the run lifecycle, console logs, compare mode, run stats, and the id and name of the workflow on the canvas. Components read it with selectors, and its `run` / `pause` / `resume` / `cancel` actions own a run from start to end. The canvas autosaves to IndexedDB in the browser and has undo and redo; both subscribe to the store, so nothing that edits the graph knows about them. React Flow keeps its own state for pan, zoom and drag.

### Detail by area

The rules for one area are in a `CLAUDE.md` in its directory. Claude Code loads one when it reads a file there. Read it yourself before changing that area from somewhere else, and put new detail there, not here.

- `lib/execution/CLAUDE.md`: the runner's files, streaming a reply to the console, error recovery, mock and live modes, LLM judges
- `lib/providers/CLAUDE.md`: the provider interface, model strings, the registry, listed models, OpenAI-compatible endpoints, the default model, adding a provider
- `lib/store/CLAUDE.md`: store slices, the run lifecycle, autosave, undo and redo
- `lib/score/CLAUDE.md`: the Score node, its judge, how scores are stored and shown
- `lib/compare/CLAUDE.md`: saved compare runs, ratings, wins per model
- `lib/batch/CLAUDE.md`: batch runs over a CSV
- `components/CLAUDE.md`: React Flow conventions (handles, node origin, derived edges), drag-and-drop, console rendering and auto-scroll, node state updates
- `app/about/CLAUDE.md`: the About page
- `types/CLAUDE.md`: what each file in `types/` holds

### Rules that reach across areas

- A field a run writes to node data must be in `RUN_STATE_FIELDS` (`lib/parseWorkflow.ts`), or every run becomes an undo step and the field is saved with the workflow
- Anything that swaps the canvas for another workflow (template load, import, restore from History, clear) goes through `replaceWorkflow` in the store
- A model string is `provider/model-id`. Split it with `parseModel` (`lib/providers/model-id.ts`), never `split('/')`: an ID may contain slashes. Whether a provider needs a key is `needsApiKey` and whether a model has a price is `hasKnownPrice` (`lib/providers/model-lookup.ts`); never check a provider's name
- An executor passes `context.signal` to a provider call, reports the call with `recordModelCall` (in mock mode too), and writes a streamed line with `log:append` and then `log:update` by id, never "the last line": nodes in a wave run concurrently
- Agents and LLM judges each have a mock or live mode. Templates load in mock, and going live goes through `requestLive` in the store
- An agent's saved prompt versions are settings in its node data (`promptVersions`, `promptVersion`), never run state. Read them with `readVersions` and `versionState` (`lib/prompt-versions/versions.ts`): a file may hold anything, and the label on the panel and in History must come from the same function. Compare can run two versions of one agent's prompt in place of the model list (`versionCompare` in the store); the pair is references, read with `activeVersionCompare` every time, never frozen text (it gives the pair that is running while its run goes)
- Update nodes with a functional update (`setNodes(nodes => nodes.map(...))`), so a run's concurrent updates are not lost
- A new API route, or a new way to call a model or reach the server, has to respect the demo build (see "Demo build")

### Component Organization

```
app/
  layout.tsx            # Root layout with nav bar (Editor | History | Templates | Docs | About)
  page.tsx              # Main editor — wires store to execution and UI
  history/page.tsx      # Run history page (StatsBar, TrendCharts, ModelWins, RunTable, RunDetailDrawer)
  templates/page.tsx    # Template gallery (built-in + user-saved templates)
  docs/[slug]/page.tsx  # User guide, rendered from the markdown files in docs/guide/
  about/                # About page: page.tsx, about.css, opengraph-image.tsx (app/about/CLAUDE.md)
  api/runs/             # Run CRUD + stats + export/import API routes, ratings and preferred lane of a run
  api/ratings/          # All ratings (GET) and the import of old ones
  api/templates/        # Template CRUD API routes

components/
  viewport/             # React Flow canvas (drag-and-drop, connections)
  nodes/                # All 11 node renderers, NodeChrome wrapper
  palette/              # Left sidebar with draggable node templates
  properties/           # Right sidebar for editing selected node (per-type panels)
  console/              # Execution log panel with auto-scroll
  run-panel/            # Bottom panel tabs: Console | Memory | Audit trail
  memory-inspector/     # Values and change history of the run's memory
  audit-trail/          # Router decisions, human reviews, memory writes (JSON export)
  compare-console/      # N-column compare log panel with word/sentence diff overlay
  toolbar/              # Top toolbar (undo / redo, file actions, run controls) + CompareControls
  header.tsx            # Workflow name input + Toolbar
  workflow-menu/        # Saved workflows list next to the name (new, switch, rename, delete)
  workflow-persistence.tsx  # Starts autosave from the root layout; renders nothing
  workflow-history.tsx  # Starts the undo history from the editor and listens for the shortcuts; renders nothing
  settings/             # Settings modal: API keys, OpenAI-compatible endpoints, default model
  model-picker.tsx      # Model field with suggestions; any ID can be typed (agent, judges, Compare, endpoint cards)
  prompt-versions/      # The version line under an agent's Prompt field and the version dialog (list, diff, restore)
  diff-tokens.tsx       # Renders one side of a word diff (compare console, version dialog)
  error-dialog.tsx      # Error recovery dialog (Retry, Skip, Abort)
  observability-panel/  # Collapsible stats panel (per-node latency, tokens, cost)
  annotation-bar/       # Rating bar (👍/👎, stars, notes) + CSV export, shown in the History drawer (one per lane for a compare run)
  history/              # StatsBar, TrendCharts, ModelWins, RunTable, RunDetailDrawer, CompareLanes
  nav/                  # Top nav bar (Editor | History | Templates | Docs | About); below 640 px the links are a menu behind a button
  about/                # About page parts: HeroFlow, mini diagrams, NodeGallery, Screens, Reveal
  docs/                 # Markdown renderer for the user guide
  templates/            # TemplateCard, SaveTemplateModal
  ui/                   # shadcn/ui components

lib/
  execution/            # The runner, one executor per node type, judges, mock pacing (lib/execution/CLAUDE.md)
  score/                # Score node logic: rules, judge prompt and reply reader, formatting, validation (lib/score/CLAUDE.md)
  providers/            # LLM providers, model strings, pricing, default model (lib/providers/CLAUDE.md)
  settings/             # Endpoint card logic (endpoint-form.ts) and saving (save-endpoints.ts)
  tools/                # Tool dispatch (web-search, http, code-exec, database)
  db/                   # SQLite via better-sqlite3 (runs-repo, batch-repo, compare-repo, ratings-repo, scores-repo, templates-repo, getDb/migrate)
  store/                # Zustand store, compare run lifecycle, autosave, undo and redo (lib/store/CLAUDE.md)
  prompt-versions/      # Saved versions of an agent's prompt: state and label, save and restore, dialog entries, what a run used
  diff/
    word-diff.ts        # LCS-based word-level diff
    sentence-diff.ts    # LCS-based sentence-level diff
  document/             # PDF parsing and chunking
  templates/
    built-in.ts         # BUILT_IN_TEMPLATES static array (11 entries)
  storage/              # API keys and endpoints (localStorage), saved workflows (IndexedDB), stash for a closing tab
  docs/                 # GUIDES list, guide file loader, link and heading-id helpers
  about/                # About page data: hero-timeline.ts (the self-running workflow), screens.ts (its screenshots)
  annotation/           # Ratings: API calls, save timing, CSV/JSON export, one-time copy from localStorage
  compare/              # Saved compare runs: what is stored, validation, what the drawer shows, wins per model (lib/compare/CLAUDE.md)
  node-types/           # Node type registry (palette entry, canvas component, properties panel, executor)
  batch/                # Dataset runs (lib/batch/CLAUDE.md)
  press.ts              # Tells when a mouse press is over, for a field that commits on blur
  topoSort.ts           # Topological sort + cycle detection
  exportJSON.ts         # Workflow download (named after the workflow, without run state)
  importJSON.ts         # Reads a workflow file; returns a result instead of alerting
  parseWorkflow.ts      # Pure workflow JSON parsing, stripRunState, withRunStateFrom, workflowFileName
```

### JSON Flow Format

Workflows are saved/loaded as JSON with this structure (`name` is optional; last-run fields such as `executionState` are stripped on export and on import):
```json
{
  "name": "My workflow",
  "nodes": [
    {
      "id": "unique-id",
      "type": "agent" | "tool" | "result" | "prompt",
      "position": { "x": 100, "y": 100 },
      "data": { /* type-specific fields */ }
    }
  ],
  "edges": [
    {
      "id": "edge-id",
      "source": "node-id",
      "target": "node-id",
      "markerEnd": { "type": "arrowclosed" }
    }
  ]
}
```

### Path Aliases

`@/*` resolves to the root directory (configured in `tsconfig.json`).

## Key Implementation Details

### Adding a New Node Type

1. Define data interface in `types/your-type.ts`
   - Include `executionState?: 'idle' | 'executing' | 'completed' | 'error'`
   - Include `executionError?: string` for error messages
2. Export from `types/index.ts` and add to `NodeData` union in `types/graph.ts`
3. Create the canvas component in `components/nodes/your-type-node.tsx` using the `NodeChrome` wrapper, and add the type's icon and palette group to `lib/node-types/visuals.ts`
   - Pass `executionState` and `executionError` to NodeChrome for visual state display
4. Create the properties panel in `components/properties/your-type-properties.tsx`
5. Write an executor in `lib/execution/executors/your-type-executor.ts` implementing `NodeExecutor` (`execute()` returns `{ output, dataPatch? }`; throw to fail the node) and import it from `lib/execution/executors/index.ts`
6. Register the type in `lib/node-types/built-in/your-type.tsx` with `registerNodeType({ type, palette, executor, canvasComponent, propertiesComponent })` and import it from `lib/node-types/built-in/index.ts`. The palette, the canvas `nodeTypes` map and the properties router all read from this registry
7. The runner sets `executing` / `completed` / `error` states and handles error recovery for every executor; only branching nodes (router, loop) need changes in `parallel-runner.ts`

## Visual Design

The app has one dark theme, defined as CSS variables in `app/globals.css` and exposed to Tailwind as semantic colours. Use those, not raw palette classes (`bg-white`, `text-gray-500`, `bg-indigo-600`):

- Surfaces, darkest to lightest: `bg-background` (canvas, page), `bg-card` (panels, cards), `bg-popover` (dialogs), `bg-accent` (hover)
- Text: `text-foreground`, `text-muted-foreground`
- `primary` (blue) is the single accent: the main action and selection. `--running` (purple) is only for the outline of a running agent and the marching ants into it; `--flowing` (yellow) is only for the same two things on any other running node
- Status: `success`, `warning`, `destructive`, `info`, usually as `bg-success/15 text-success`
- `field` styles native inputs, selects and textareas; `eyebrow` is the small uppercase section label
- Nodes on the canvas are monochrome icons inside a shape. The shape says which palette group the node is in (Inputs: a box with a point on its right side, Processing: rounded square, Control flow: diamond, Output: circle) and the icon says which type; colour only reports state. `lib/node-types/visuals.ts` holds the icon, label and group for each type, and the canvas, palette, properties header and template badges all read from it, so a new node type needs an entry there
- Nodes are built with `NodeChrome` (`type`, `title`, optional `icon`, `meta`, `captionAbove` and custom `handles`). The caption shows the name and at most one line of run-time detail (`meta`); settings belong in the properties panel. Shapes are drawn by `components/nodes/node-shape.tsx`, and state styling lives under `.node-glyph` / `.node-shape` in `globals.css`
- Recharts needs literal colours; the ones in `components/history/trend-charts.tsx` mirror the tokens

## Limits and what is not built

- There are no user accounts. API keys are kept unencrypted in `localStorage`, and run history is a SQLite file on the machine running the server, not shared between deployments
- Two tabs on the same workflow overwrite each other's saves (last write wins)
- The audit trail and run memory belong to the current page: they are gone after a reload unless exported
- Not built: collaboration (shareable run URLs, ratings by several people, hosted persistence; how it would be hosted is undecided) and Playwright end-to-end tests (deferred until the product has settled)
