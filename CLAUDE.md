# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

agent-workflow-sandbox is a visual, node-based editor for designing, executing, and evaluating multi-agent AI workflows. Built with Next.js, React Flow, and TypeScript.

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

`tests/lib/execution/run-path.test.ts` and `tests/lib/store/workflow-store-run.test.ts` drive the same path as the Run button (real executors, a fake LLM provider, every built-in template in mock mode). Extend them when changing the runner, the store's run lifecycle, or an executor.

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
- **Document**: File upload node (PDF, TXT, MD, code files) with automatic text extraction
- **Chunker**: Splits document content into chunks (fixed size or semantic)
- **Agent**: Executes LLM prompts with any `provider/model-id` (OpenAI, Anthropic, Google AI, Ollama, or an OpenAI-compatible endpoint)
- **Tool**: Executes real integrations — Web Search (Brave API), HTTP requests, JavaScript code (WebContainers), mock Database queries
- **Score**: Grades the text that reaches it by rules (contains, regex, valid JSON, length) or by an LLM judge with a rubric, and passes the text on unchanged
- **Router**: Conditional branching — keyword, sentiment, LLM-as-Judge, or JSON-field strategies
- **Loop**: Iterates a workflow section up to N times; supports keyword or LLM-judge break conditions
- **Memory**: Reads/writes named keys in workflow-scoped or global memory (`MemoryManager`)
- **Human Review**: Pauses execution for manual approval — single or multi-reviewer, approve/reject or edit-and-approve modes
- **Result**: Terminal node that displays final workflow output

Each node type has its own data structure in `types/`:
- `types/prompt.ts` - PromptData (name, text)
- `types/document.ts` - DocumentData (name, content, fileName, fileType, fileSize)
- `types/chunker.ts` - ChunkerData (name, strategy, chunkSize, overlap)
- `types/agent.ts` - AgentData (name, model, prompt, systemPrompt, mode, mockResponses, streaming, temperature, maxTokens)
- `types/tool.ts` - ToolData (name, kind, config)
- `types/router.ts` - RouterData (name, strategy, routes, executionState)
- `types/loop.ts` - LoopData (name, maxIterations, breakCondition, executionState)
- `types/memory.ts` - MemoryData (name, scope, mode, keys)
- `types/human-review.ts` - HumanReviewData (name, instructions, mode, multiReview settings)
- `types/output.ts` - OutputData (name, preview)
- `types/score.ts` - ScoreData (name, mode, rules, judge, and the run state `lastScore` / `scoreError`), Score (what one Score node gave), StoredScore (a Score with the lane and batch row it belongs to, `-1` for neither), ScoreSummary (a run's scores for the History table)
- `types/run.ts` - StoredRun, StoredRunOutput (run history persistence)
- `types/annotation.ts` - Annotation: a rating as it was kept in `localStorage`, read only to copy it to the database
- `types/compare-run.ts` - CompareLane, LaneOutput, Rating, RatingPatch, `WHOLE_RUN` (saved compare runs and ratings)
- `types/stats.ts` - NodeStats, RunStats (observability). `RunStats.nodes` has one entry per execution, so a node in a loop appears once per pass; an execution of a Score node that gave a score carries it as `score`; `groupNodeStats` (`lib/stats/group-node-stats.ts`) folds them into one row per node for display. `totalLatencyMs` is the elapsed time of the run, and `waitingMs` is the part of it spent paused or at the error panel (History durations leave it out)

All node types include an `executionState` field ('idle' | 'executing' | 'completed' | 'error') and optional `executionError` for error handling.

### State Management

Global state is managed by a **Zustand store** at `lib/store/workflow-store.ts` (`useWorkflowStore`). Key slices:
- `nodes` / `edges`: Workflow graph
- `executionStatus` / `executionControl`: Run lifecycle ref
- `logs`: Console output
- `compareMode` / `compareProviders` / `compareLogs`: Compare mode state
- `runStats` / `statsOpen`: Observability panel
- `runMemory` / `runAuditLog`: Memory and audit log of the current (or last) single run, shown in the Memory and Audit trail tabs
- `runCalls`: What each model call of the current (or last) run was given (`ModelCall` in `types/model-call.ts`). Executors report a call with `recordModelCall` (`lib/execution/events.ts`), in mock mode too (a Score node's judge is kind `score-judge`); the properties panel shows them under "Model input" (`components/properties/model-calls.tsx`)
- `workflowName`: Editable name displayed in the header
- `canUndo` / `canRedo`: Whether the undo history has a step to go back or forward to. Kept by `lib/store/workflow-history.ts`; nothing else sets them
- `workflowId` / `saveError`: Id of the workflow on the canvas, and why the last autosave failed (null when saving works; the header shows "Not saved" otherwise)
- `currentError`: Error dialog state
- `settingsOpen`: Settings modal visibility

Components read from the store with selectors; `app/page.tsx` calls store actions directly for execution control. The store's `run` / `pause` / `resume` / `cancel` actions own the whole run lifecycle: each run gets its own control object, and `cancel` detaches the run's event bridge immediately. Anything that swaps the canvas for another workflow (template load, import, restore from History, clear) goes through `replaceWorkflow`, which stops a run in flight and clears the console, stats, memory and audit trail. It gives the workflow a new `workflowId` unless one is passed (opening a saved workflow, or Clear, which empties the same workflow).

The canvas is saved in the browser. `lib/store/workflow-persistence.ts` subscribes to the store, restores the workflow that was open last, and writes a copy without run state (`stripRunState`) to IndexedDB (`lib/storage/workflow-db.ts`) half a second after a change; it writes nothing for changes that are only run state, and waits for a run to finish. The database keeps a small summary row per workflow next to the full record, so the menu's list never loads document text. Changes that differ only in React Flow's view state (`selected`, `dragging`, `measured`) are not treated as changes at all. A write that fails leaves the workflow marked unsaved: on the canvas it is retried on the next change or flush, and the menu's `open` / `createNew` hold back (`'unsaved'`) unless told otherwise; once swapped away it is kept in memory and retried when a write works. On `pagehide` / hidden, `hide()` first puts unsaved changes in localStorage (`lib/storage/workflow-stash.ts`), because an IndexedDB write may not finish before the tab is gone; the next start writes them to the database if they are newer than the record. A change of `workflowId` is how it knows the canvas was swapped, and it writes what was pending under the previous id first. `components/workflow-persistence.tsx` starts it from the root layout, and `components/workflow-menu/` is the list of saved workflows in the header. Template load, import and restore from History therefore open as a new saved workflow. `tests/lib/store/workflow-persistence.test.ts` covers the save lifecycle with `fake-indexeddb`.

Undo and redo live in `lib/store/workflow-history.ts`, which subscribes to the store as autosave does; nothing that edits the graph knows about it. `sameGraph` (`lib/store/graph-compare.ts`) decides what is an edit: two graphs that differ only in view state or in what `stripRunState` removes are the same, so a run adds no step. A field a run writes to node data must therefore be in `RUN_STATE_FIELDS` (`lib/parseWorkflow.ts`), or every run becomes an undo step and the field is saved with the workflow (a Score node's `lastScore` and `scoreError` are there). Two settings double as run output and are handled by `stripRunState` itself: a write-mode Memory node's `keys` and `multiReview.decisions` on a Human Review node. A step is recorded with the graph as it was before the edit: a drag when it ends, store updates in the same tick as one step (React Flow deletes a node and its edges in two updates), and edits to one setting of one node (or moves of the same nodes, as a held arrow key makes) less than 500 ms apart as one step. Steps are kept without run state. Undo and redo put a snapshot back through `withRunStateFrom`, which keeps the run state, selection and measurements of items still on the canvas; they do nothing during a run, a compare run or a drag. A change of `workflowId` empties the history, so Clear (same id) can be undone and opening another workflow cannot. `components/workflow-history.tsx` starts it from the editor page and handles the shortcuts (`undoShortcut` in `lib/store/undo-shortcut.ts` leaves text fields alone, but not dropdowns or checkboxes, and does nothing while a dialog is open: it looks for `aria-modal="true"`, which `Dialog` in `components/ui/dialog.tsx` sets). `tests/lib/store/workflow-history.test.ts` covers it, and `tests/lib/store/workflow-store-run.test.ts` checks that running each built-in template adds no step.

The app also uses React Flow's built-in state management for viewport interactions (pan, zoom, drag).

### Batch runs

`lib/batch/` runs a workflow once per CSV row: `csv.ts`, `columns.ts` (a column fills the Prompt node of the same name), `run-row.ts` / `batch-runner.ts`, `estimate.ts`, `plan.ts` (what the setup dialog and `start()` both check) and `export-csv.ts`. Each row is one `runParallel` call with `errorPolicy: 'skip'`, `reviewPolicy: 'hold'` (the run ends before a Human Review node; it never auto-approves), its own `globalMemory` and `unpaced: true`. `lib/store/batch-store.ts` owns the lifecycle: it works from a snapshot of the graph, sets `batchActive` in the workflow store (which blocks Run and Compare), stops on `onWorkflowReplaced`, and saves to History as it goes (`POST /api/runs` with `batch`, one `POST /api/runs/[id]/rows` per row, then `PATCH`). Batches live in the `batches` and `batch_rows` tables. The demo runs no batches.

### Scores

A Score node (`lib/execution/executors/score-executor.ts`) is a measurement: its output is its input, and a fail completes the node like a pass. `lib/score/` holds the logic: `rules.ts` (rule mode), `judge.ts` (the judge's prompt, the call and `readScoreReply`), `format.ts`, `defaults.ts`, `from-stats.ts`, `validate.ts` and `summary.ts`.

- The judge has a mode, `judge.mode`; unset means mock (the node type came with the field, unlike the router's and loop's judges). A mock judge gives `judge.mockValue`, or a pass. `modelCallMode` / `withModelCallMode`, `summarizeLive` and the batch estimate count it like the other judges, and the executor treats it as mock in the demo.
- A live judge whose call fails, or whose reply has no readable score (none, one off the scale, or two that disagree), leaves the node completed with no score: `scoreError` is set, the console says "Not scored", and the run is not an error. It is never turned into a fail. A judge that cannot be called as set up (`ScoreSetupError`: malformed model, unknown provider, missing key) fails the node, and so do a rule that is not valid, no rules and no rubric. A cancelled run is neither.
- The executor returns `lastScore` in its data patch. The runner copies it onto that execution's `NodeStats.score`; `lastScores(stats)` gives one score per node (the last pass of a node in a loop).
- Scores are stored in the `scores` table (`lib/db/scores-repo.ts`), keyed by run, lane, batch row and node, and nowhere else: `upsertBatchRow` and `insertLanes` drop `scores` before they write a row's or lane's JSON. A single run sends `scores` with `POST /api/runs`; a compare run sends them on each lane (`CompareLane.scores`, set by `buildCompareSave`); a batch sends them on each row (`RowResult.scores`, set by `runRow`) to `POST /api/runs/[id]/rows`, which replaces that row's scores so a retried save is safe. `placedScores` (`lib/score/place.ts`) gives each its lane and row, and `scoresError` checks that a score sits where the run has a place for it and that no node is scored twice there. Run detail returns every score at the top and puts each lane's and row's own on it (`scoresAt`); a run file has the one list at the top, and import also takes scores on rows or lanes. `listRuns` adds a `ScoreSummary` per run, over all lanes and rows, for the History table's Score column (`summaryText`).
- `components/history/run-scores.tsx` lists scores: for a single run in the drawer, in each lane of a compare run, and in a batch row's details. A batch table has a column per Score node (`lib/batch/score-columns.ts`: the workflow's Score nodes, so a node no row reached still has a column, and two of one name are numbered; the header counts passes among the rows scored; in History a batch with no score at all has no score columns, since one saved before scores were kept looks the same), and the batch CSV has a score and a reason column for each. Scores do not count towards wins per model.

### Compare runs in History

`lib/store/compare-run.ts` owns the compare lifecycle (`startCompareRun`, `pauseCompareRun`, `resumeCompareRun`, `cancelCompareRun`). A finished run is posted to `POST /api/runs` with `compare.lanes` (built by `lib/compare/build-save.ts`) from the graph as it was at the start: one `runs` row plus one `compare_lanes` row per model (`lib/db/compare-repo.ts`). A cancelled run, or one stopped because the workflow was replaced, is not saved, and the demo saves none. `components/history/compare-lanes.tsx` shows a saved run (`lib/compare/lane-output.ts` picks the outputs); `PUT /api/runs/[id]/preferred` marks at most one lane.

Ratings are in the `ratings` table (`lib/db/ratings-repo.ts`), keyed by run and lane, with `-1` (`WHOLE_RUN`) for the whole run: a compare run is rated only by lane, single and batch runs only as a whole (`laneAllowed` in `lib/compare/validate.ts`, which also checks lanes and ratings from a request or file). The rating bar saves through `lib/annotation/api.ts`, timed by `lib/annotation/saver.ts` (thumbs and stars at once, notes after 500 ms). Run export and import carry lanes and ratings. Whole-run ratings left in `localStorage` are copied to the server once, when History is opened (`lib/annotation/copy-local.ts`, `POST /api/ratings/import`); the browser copy stays. "Top models used" counts a compare run's lane models, not those in its saved workflow (`getModelUsage`).

Wins per model (`components/history/model-wins.tsx`) comes with the History stats: `GET /api/runs/stats` returns `wins`, built by `summarizeWins` (`lib/compare/wins.ts`) from `getContests` (`lib/db/compare-repo.ts`). A win is the preferred lane of a compare run. A run counts for nobody when its lanes all have one model, when it has no preferred lane, or when it is all mock (part mock counts); a model in two lanes entered the run once. The server sends one point per counted run and the page groups them by day in the reader's time zone (`cumulativeWinsByDay`). A model's line colour is its place in the order of first wins, so it never changes as runs are added. The page refetches the stats, without the loading state, when a preferred lane is saved or a run is deleted.

### About page

`/about` (`app/about/page.tsx`) is the page to link to from outside: what the app is, shown with its own parts. It is static, calls no API and is the same in the demo build apart from one line under the buttons. The editor stays at `/`.

- The workflow that runs itself in the hero is `components/about/hero-flow.tsx`. It draws with the canvas's `NodeShapeSvg`, `RunningStripesDefs` and `getNodeVisual`, so a change to a node's look shows up there. What it shows at a given moment (node states, edges, console lines) comes from `lib/about/hero-timeline.ts`, a pure function of the time since the cycle began; `tests/lib/about/hero-timeline.test.ts` covers it. It stops while off screen and shows a finished run when motion is reduced.
- `components/about/node-gallery.tsx` lists every type in `NODE_VISUALS`, so a new node type appears there by itself. Its stripes come from the hero's `RunningStripesDefs`.
- The screenshots are guide images (`ABOUT_SCREENS` in `lib/about/screens.ts`, served by `/docs/images`). They share one frame, so `tests/lib/about/screens.test.ts` checks that each exists and is no wider in shape than the frame; retake them with the guide's.
- Styles are in `app/about/about.css`, all under `about-` class names, with every animation turned off under `prefers-reduced-motion`. Sections fade in through `Reveal`, and a `<noscript>` style shows them when no script runs.
- `app/about/opengraph-image.tsx` draws the picture a shared link shows. It needs literal hex colours. Next makes its URL absolute from Vercel's production URL, so there is no `metadataBase` to set.
- The copy states numbers loosely on purpose ("More than 1,300 tests"); correct it if one stops being true.

### Component Organization

```
app/
  layout.tsx            # Root layout with nav bar (Editor | History | Templates | Docs | About)
  page.tsx              # Main editor — wires store to execution and UI
  history/page.tsx      # Run history page (StatsBar, TrendCharts, ModelWins, RunTable, RunDetailDrawer)
  templates/page.tsx    # Template gallery (built-in + user-saved templates)
  docs/[slug]/page.tsx  # User guide, rendered from the markdown files in docs/guide/
  about/                # About page (see "About page"): page.tsx, about.css, opengraph-image.tsx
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
  execution/
    parallel-runner.ts  # DAG execution engine — waves, branching, pause/resume/cancel, metrics
    node-executor.ts    # NodeExecutor interface + registry; shared ExecutionStatus/RunOptions types
    executors/          # One executor per node type
    events.ts           # ExecutionEventEmitter, log line ids (createLogId, createLogReducer)
    mock-pacing.ts      # How long mock replies, mock judges and nodes that call no model take; typing-out frames
    memory-manager.ts   # MemoryManager class (workflow + global scopes)
    audit-log.ts        # AuditLog class
    levels.ts           # Groups nodes into parallel execution levels
    compare-runner.ts   # N-provider parallel compare runs
    route-evaluator.ts  # Router strategy evaluation (keyword, sentiment, LLM-judge, JSON)
    loop-evaluator.ts   # Loop break condition evaluation
    judge.ts            # Shared by both LLM judges: JUDGE_MAX_TOKENS, empty-reply check
    live-summary.ts     # What going live will call and cost
  score/                # Score node logic: rules, judge prompt and reply reader, formatting, validation (see "Scores")
  providers/            # LLM provider abstractions (OpenAI, Anthropic, Google, Ollama, OpenAI-compatible)
    model-id.ts         # parseModel / formatModel
    model-lookup.ts     # What the registry knows about a model string (key needed, price known, fixed temperature)
    model-picker.ts     # Suggestions, the note under the model field, and when typed text is committed (draftAction)
    temperature.ts      # withTemperature: OpenAI and Anthropic ask again without a temperature the model rejects
    openai-compatible.ts  # Provider for one user-added endpoint
    endpoint-sync.ts    # Keeps the registry in step with stored endpoints
    default-model.ts    # Which model templates and new agents start with
  settings/             # Endpoint card logic (endpoint-form.ts) and saving (save-endpoints.ts)
  tools/                # Tool dispatch (web-search, http, code-exec, database)
  db/                   # SQLite via better-sqlite3 (runs-repo, batch-repo, compare-repo, ratings-repo, scores-repo, templates-repo, getDb/migrate)
  store/
    workflow-store.ts   # Zustand store (primary app state)
    compare-run.ts      # Compare run lifecycle and saving (see "Compare runs in History")
    workflow-persistence.ts  # Autosave and restore of the canvas; open / new / rename / delete
    persistence-instance.ts  # The page's one persistence instance
    workflow-history.ts # Undo and redo of graph edits
    history-instance.ts # The page's one undo history
    graph-compare.ts    # sameItems (view state ignored), sameGraph (run state ignored too)
    undo-shortcut.ts    # Which key presses mean undo or redo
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
  compare/              # Saved compare runs: what is stored, validation, what the drawer shows, wins per model
  node-types/           # Node type registry (palette entry, canvas component, properties panel, executor)
  batch/                # Dataset runs (see "Batch runs")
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

### Drag-and-Drop Flow

1. User drags PaletteItem from left sidebar (`components/palette-item/`)
2. Palette item encodes node type + metadata in `dataTransfer`
3. ViewPort's `onDrop` handler (`components/viewport/index.tsx`):
   - Passes `event.clientX/clientY` straight to `screenToFlowPosition` (it already accounts for the canvas offset) and centres the card header under the cursor
   - Generates unique ID
   - Creates new node with default data
   - Adds to nodes array

### Path Aliases

`@/*` resolves to the root directory (configured in `tsconfig.json`).

## Important Implementation Patterns

### Streaming Response Handling
When implementing streaming LLM calls:
1. Use `AsyncIterableIterator<string>` for the stream
2. Accumulate tokens in a buffer for complete response storage
3. Append the line once with `log:append` and an `id` from `createLogId(nodeId)`, then replace it with `log:update` using the same id. Never update "the last line": nodes in the same wave run concurrently
4. Add streaming cursor (`▌`) to show active streaming
5. Pass `context.signal` to the provider call and check it (and `executionControl.current`) inside the streaming loop. The runner aborts the signal when the run is cancelled
6. Handle errors by catching and showing error dialog

### Console Markdown
`formatLog` (`components/console/format-log.tsx`) renders the model text of an agent line or the Final line as markdown when `consoleMarkdown` is on in the store and `looksLikeMarkdown` says so (`lib/console/log-parts.ts`). The check is strict on purpose: code returned as plain text must not be rendered. Everything else is shown as logged.

### Console Auto-Scroll Behavior
The console (`components/console/index.tsx`) implements smart auto-scrolling:
- Auto-scrolls during streaming to show latest output
- Detects manual user scrolling and disables auto-scroll
- Re-enables auto-scroll when user scrolls to bottom
- Uses `scrollHeight - scrollTop - clientHeight < 1` threshold (4 px in compare columns)

### Error Recovery Flow
1. When node execution throws error, set `executionState: 'error'` and `executionError: message`
2. Call `setCurrentError({ nodeId, nodeName, message })` to show the error panel (`components/error-dialog.tsx`). It is not modal: the canvas and properties panel stay usable while the run waits, and it can be dragged by its header off a node it covers
3. The runner emits `error-recovery:request` and waits on `errorRecoveryAction.current` (compare mode uses `errorPolicy: 'skip'` and never asks)
4. The error dialog sets `errorRecoveryAction.current`
5. Handle action:
   - **retry**: The node is left un-executed and the next wave runs it again. The runner works from a snapshot of the nodes, so it first asks `engine.getNode` for the node as it is now
   - **skip**: Leave node in 'error', continue to next node. A downstream node left with no input at all is not run (`isStarved` in the runner); a Result still runs and reports that nothing reached it
   - **abort**: Reset all nodes, exit execution loop

### State Update Batching
When updating node states during execution:
```typescript
setNodes(nodes => nodes.map(n =>
  n.id === nodeId
    ? { ...n, data: { ...n.data, executionState: 'executing' } }
    : n
));
```
Always use functional updates for React state to ensure latest state is used.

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

### Execution Flow Walkthrough

When user clicks "Run":
1. `run()` in `app/page.tsx` invokes `runParallel()` from `lib/execution/parallel-runner.ts` (via the Zustand store's `run` action)
2. Logs are cleared, topological sort validates no cycles, nodes grouped into parallel levels
3. For each level (concurrent within a level, sequential across levels):
   - Set node state to 'executing' (striped outline: purple for an agent, yellow for any other node)
   - Collect outputs from all incoming edges
   - Execute node logic based on type:
     - **Prompt**: Returns text directly
     - **Document**: Returns file content (PDF extraction if needed)
     - **Chunker**: Splits input into chunks using chosen strategy
     - **Agent** (Mock): Returns its next scripted reply (`mockResponses`, one per call in a run, last one repeats), or a stock reply that says no model was called
     - **Agent** (Live): Calls real LLM provider API — streaming, cost tracking, error recovery
     - **Tool**: Dispatches to real integration (web-search, http, code-exec, database)
     - **Router**: Evaluates routes, executes only the matching branch
     - **Loop**: Runs the loop body up to maxIterations, checking break condition each pass
     - **Memory**: Reads or writes named keys via `MemoryManager`
     - **Human Review**: Pauses execution, waits for reviewer decision in the UI
     - **Result**: Displays final output
   - Store output in `nodeOutputs` map
   - Update node state to 'completed' (green border) or 'error' (red border)
   - Append logs with color-coded prefixes (🤖 Agent, 📄 Document, 🔀 Router, etc.)
4. Run auto-saved to SQLite history; "Done" logged with the total cost when there is one, or "Done with N skipped error(s)" when failed nodes were skipped

**Execution Controls:**
- **Pause**: Sets status to 'paused', completes current node, waits for resume
- **Resume**: Changes status back to 'running', continues with next node
- **Cancel**: Sets status to 'cancelled', aborts LLM requests in flight, resets all nodes to 'idle', stops execution

**Error Recovery:**
- On error: Pause execution, show error dialog with node name and message
- **Retry**: Re-execute the failed node after user fixes the issue
- **Skip**: Continue to next nodes, leave failed node in error state (the run is saved to History as `error`)
- **Abort**: Cancel entire workflow, reset all nodes to idle

### React Flow Integration

The app uses `@xyflow/react` (v12.x) for the visual canvas:
- `ReactFlowProvider` wraps entire app in `app/page.tsx`
- `useReactFlow` hook in ViewPort provides `screenToFlowPosition` for drop handling
- Node positions are absolute coordinates, managed by React Flow
- Handle convention: input (target) on the left edge, output (source) on the right edge. Handles are neutral grey; they turn blue on hover, and every input turns blue while a connection is being dragged. The branch a router or loop took turns green. Router routes leave from the right, with the default route at the bottom; Loop has `continue` on the right and `exit` at the bottom. `NodeChrome` keeps the older handle ids (`top-source`, `bottom-target`, …) as invisible, non-connectable handles so saved workflows still render
- Nodes are positioned by their centre (`nodeOrigin` in `components/viewport/index.tsx`), so shapes of different sizes line up; template positions are centres. Branch names (router routes, loop `continue` / `exit`) are drawn as edge labels, derived in the viewport and never saved. So are the marching ants on edges that feed a node while it runs (`flowingEdgeIds` in `lib/execution/flowing-edges.ts`, styled by `.edge--flowing`: purple into an agent, yellow into any other node). The edge returning from a loop body to its loop is drawn by `components/viewport/loop-back-edge.tsx`, also derived in the viewport

## Technology Stack

- **Framework**: Next.js 16.1.4 (App Router, Turbopack)
- **UI Library**: React 19.1.0
- **Canvas**: React Flow (@xyflow/react 12.8.6)
- **Styling**: Tailwind CSS 4 + shadcn/ui components
- **Icons**: lucide-react
- **Language**: TypeScript 5 (strict mode)
- **Package Manager**: pnpm
- **State Management**: Zustand
- **Database**: better-sqlite3 (local SQLite — run history, templates)
- **Charts**: recharts (run history trend charts)
- **LLM SDKs**:
  - `openai` (^6.16.0) - OpenAI API client
  - `@anthropic-ai/sdk` (^0.71.2) - Anthropic API client
  - `@google/generative-ai` (^0.24.1) - Google AI client
- **Document Processing**: `pdfjs-dist` (^5.4.530) - PDF text extraction
- **Code Execution**: WebContainers API (in-browser Node.js sandbox)

## Common Issues & Troubleshooting

### API Key Issues
- **Invalid key error**: Verify key is correct in Settings, test connection before running
- **Rate limit exceeded**: Wait 60 seconds, or upgrade API plan
- **Keys not persisting**: Check localStorage is enabled (not incognito mode)

### Execution Issues
- **Nodes won't execute**: Verify nodes are connected with visible arrows
- **Cycle detected error**: Remove circular connections between nodes
- **Long execution time**: Large documents or complex prompts take longer; consider chunking
- **High costs**: Switch to cheaper models (gpt-6-luna, claude-haiku-5-5, gemini-3.5-flash-lite) or use mock mode

### Document Issues
- **PDF extraction fails**: Some PDFs have image-only text; try OCR or different file
- **Upload fails**: Check file size is under 10MB
- **Empty preview**: File may be corrupt or encoded differently

### Streaming Issues
- **No streaming visible**: Verify "Streaming" checkbox is enabled in agent properties
- **Streaming cuts off**: May have hit max tokens limit; increase in properties

### Visual Issues
- **Nodes not connecting**: Drag from an output handle (right side of a node) to an input handle (left side)
- **Console not scrolling**: Auto-scroll disabled; scroll to bottom to re-enable
- **Execution states not updating**: Refresh page; this is a rare React state sync issue

## Known Limitations

### Current Architecture
- **Workflows are saved per browser**: The canvas autosaves to IndexedDB in the browser; saved workflows are not shared between browsers or devices, and two tabs on the same workflow overwrite each other (last write wins). Use Export JSON to move a workflow
- **Run history is local**: SQLite DB lives on the server process; not shared across instances or deployments
- **No user authentication**: Anyone with browser access can use stored keys and see run history

### Security & Storage
- **Plain text API keys**: Keys stored unencrypted in localStorage
- **No user authentication**: Anyone with browser access can use stored keys
- **Audit trail is session-scoped**: The AuditLog captures events for the current session only; it is not persisted across page reloads (export to JSON before closing the tab to retain history)

### Provider Limitations
- **Ollama**: Requires local installation, models must be pulled manually
- **Context windows**: Very large documents may exceed model limits (varies by model)
- **Streaming**: Not all models support streaming (depends on provider implementation)

## Provider System

The application supports multiple LLM providers through a unified abstraction layer:

### Provider Architecture
- **Base Interface** (`lib/providers/base.ts`): Defines common methods for all providers
  - `complete()`: Non-streaming completion
  - `stream()`: Streaming completion (returns `AsyncIterator<StreamChunk>`)
  - `validateApiKey()`: Validates API key
  - `calculateCost()`: Cost from token usage; returns 0 for a model that is not in the pricing table
  - `CompletionParams.signal`: `AbortSignal` that every provider passes to its SDK or `fetch` call
  - `requiresApiKey` (optional): `false` for Ollama and endpoints; unset means true. Use it (through `needsApiKey`), never a provider-name check
  - `pricing` (optional): `'listed'` (a model has a price when it is in `models`; the default), `'free'` (Ollama) or `'unknown'` (endpoints)
- **Model strings** (`lib/providers/model-id.ts`): `provider/model-id`, split by `parseModel` on the first slash only, so an ID may contain slashes; `formatModel` is the inverse. Never `split('/')` a model string
- **Lookup** (`lib/providers/model-lookup.ts`): `needsApiKey`, `findModelConfig`, `hasKnownPrice` and the unknown-provider message, all from the registry. Whether a model is priced is `hasKnownPrice`, not whether it is listed
- **Registry** (`lib/providers/registry.ts`): Centralized provider lookup by name. Endpoints are added and removed at run time (`registerProvider` / `unregisterProvider`)
- **Pricing** (`lib/providers/pricing.ts`): The built-in models and their prices
- **LLM judges** (`lib/execution/judge.ts`): the router's and the loop's judges ask for up to `JUDGE_MAX_TOKENS`, since a thinking model spends from the same limit; a live reply with no text fails the node with `The judge model returned no text.` A judge whose provider does not exist, or needs a key and has none, fails the node too. A loop judge's call that fails for another reason is logged and the loop goes on. A Score node's judge is described under "Scores"

### Supported Providers
1. **OpenAI** (4 models): gpt-6.3-astra, gpt-6.2-sol, gpt-6.1-terra, gpt-6-luna (default)
2. **Anthropic** (7 models): claude-fable-5-2, claude-opus-5-6, claude-sonnet-5-6, claude-haiku-5-5 (default), claude-opus-4-6, claude-sonnet-4-6, claude-haiku-4-5-20251001
3. **Google AI** (4 models): gemini-4-carbon, gemini-4-neon, gemini-helium, gemini-3.5-flash-lite (default)
4. **Ollama** (local models): Dynamic model discovery, no API key required
5. **OpenAI-compatible endpoints** (added by the user in Settings): any number, each registered as a provider under its own name

The listed models are suggestions: any ID can be typed for a registered provider. An unlisted model runs and costs $0 as far as the app knows.

The model field (`components/model-picker.tsx`) commits typed text on Enter or blur. When a press caused the blur, it commits as that press's click arrives, before the clicked control handles it (`lib/press.ts`): committing on pointer-down moved the control from under the pointer and the click was lost, and committing after the click would let Run or Save act on the old model.

### OpenAI-compatible endpoints
- An endpoint is `{ name, baseUrl, defaultModel? }` in localStorage (`lib/storage/endpoints.ts`); its key is stored with the other keys under its name (`getApiKey(name)`). The name is the model prefix and is fixed once saved. The list is per browser and is not part of an exported workflow
- `lib/providers/openai-compatible.ts`: one `OpenAICompatibleProvider` per endpoint, using the `openai` SDK with a `baseURL`. Sends `max_tokens`; on a 400 retries without `stream_options`, then without the temperature; removes the SDK's `x-stainless-*` headers (CORS preflights); redacts the key (of 8 characters or more) and base URL from the server's error text. `models` comes from the server's `/models` list, and a failure to fetch it leaves typing to work
- `lib/providers/endpoint-sync.ts`: `syncEndpointProviders()` makes the registry match storage and leaves built-in providers alone. It runs when `lib/providers` is first imported in the browser, when Settings is saved, and when another tab changes the endpoints or a key (`watchEndpointStorage`, a `storage` listener that `lib/providers/index.ts` adds once, never in the demo)
- A saved key applies only while the base URL's origin is unchanged (`applicableKey` in `lib/settings/endpoint-form.ts`)

### Default model
One model per hosted provider is marked `isDefault` in `lib/providers/pricing.ts` (the inexpensive one). An endpoint the user added may name a default model too (`Endpoint.defaultModel`). `lib/providers/default-model.ts` picks the default for the user, in this order: the provider chosen in Settings, if it is a hosted provider with a key or an endpoint with a default model; the first hosted provider with a key (OpenAI, Anthropic, Google); the first endpoint with a default model; and with none of those, the chosen hosted provider or OpenAI, as a label only. A stored choice that is not usable (a removed endpoint) is skipped, not erased; Settings shows it as an option of its own until the user picks another (`shownPreference`). Built-in templates take that model as an argument (`buildWorkflow(model)`), and a new agent dropped on the canvas gets it too. Nothing rewrites the model of a saved template or an imported workflow.

### Agent Execution Modes
- **Mock Mode**: Returns a scripted or canned response, no API calls, free. It is paced so a run can be watched (`lib/execution/mock-pacing.ts`): a mock agent waits, then types its reply out in the console if Streaming is on, and a mock judge takes a moment; `mockPause` stops with the run's abort signal. A node that calls no model (prompt, result, keyword router, tool and so on: `pacedAsPlainNode`) is held for `nodeMs` (600 ms) by the runner before it does its work, in live runs too, so the canvas shows it running. `tests/setup.ts` turns the waits off for unit tests. A stock reply only says that no model was called (it does not repeat the prompt, which could trip a loop's stop word or a router keyword), so a loop or router downstream needs scripted replies to take a realistic path. Every agent in the built-in templates has a script (`MOCK` in `lib/templates/built-in.ts`)
- **Live Mode**: Calls actual LLM APIs, supports streaming, tracks costs
- Templates always load in mock mode. The Mock / Live switch next to Run sets every agent and LLM judge at once (`setAgentsMode` in the store; `withModelCallMode` / `modelCallMode` say what on a node calls a model)
- Going live goes through `requestLive` in the store, which opens `LiveConfirmDialog` (models, prices, missing keys; content from `summarizeLive` in `lib/execution/live-summary.ts`) unless the user dismissed it for good.
- An LLM judge has a mode too: `judgeMode` on a router, `breakCondition.mode` on a loop, `judge.mode` on a Score node (where unset means mock). In mock it makes no model call (the router takes `mockRoute`, default the first route; the loop never breaks). Unset means live, so a workflow saved before the field existed behaves as it did

### Adding a New Provider
1. Create provider class implementing the `ModelProvider` interface in `lib/providers/your-provider.ts`
2. Implement `complete()`, `stream()`, `validateApiKey()` and `calculateCost()`, passing `params.signal` through
3. Add pricing info to `lib/providers/pricing.ts`. Set `requiresApiKey: false` if it needs no key, and `pricing` if its prices are not listed, instead of adding a provider-name check
4. Register in `lib/providers/index.ts` with `registerProvider()`
5. The model picker suggests its `models` by itself. Mark one `isDefault`, and add the provider to `DEFAULT_PROVIDER_ORDER` if templates should be able to default to it. Add its name to `RESERVED_PROVIDER_NAMES` (`lib/storage/endpoints.ts`)

A server that speaks the OpenAI chat API needs no code: the user adds it as an endpoint.

## Document Processing

### Document Node
- Supports file types: PDF, TXT, MD, JS, TS, PY, JSON, etc.
- **PDF Extraction**: Uses `pdfjs-dist` to extract text from PDFs (multi-page support)
- File size limit: 10MB (configurable)
- Content preview in properties panel (first 1000 characters)
- A Document node with no text fails, so a live agent downstream is not paid to read nothing
- Passes full text content to downstream nodes

### Chunker Node
- **Fixed Strategy**: Splits text into chunks of fixed character size with overlap
- **Semantic Strategy**: Splits at sentence boundaries while respecting max chunk size
- Configurable parameters: chunk size (100-2000 chars), overlap (0-500 chars)
- Output format: Chunks separated by `---CHUNK---` delimiter
- Visual indicator shows chunk count on canvas

## Execution State Management

All nodes track execution state for visual feedback:
- **idle** (neutral border): Node hasn't executed yet
- **executing** (slow-moving striped outline, purple for an agent and yellow for any other node): Node is currently running
- **completed** (green border): Node finished successfully
- **error** (red border): Node failed with error

State updates trigger React Flow re-renders for smooth visual transitions.

## Visual Design

The app has one dark theme, defined as CSS variables in `app/globals.css` and exposed to Tailwind as semantic colours. Use those, not raw palette classes (`bg-white`, `text-gray-500`, `bg-indigo-600`):

- Surfaces, darkest to lightest: `bg-background` (canvas, page), `bg-card` (panels, cards), `bg-popover` (dialogs), `bg-accent` (hover)
- Text: `text-foreground`, `text-muted-foreground`
- `primary` (blue) is the single accent: the main action and selection. `--running` (purple) is only for the outline of a running agent and the marching ants into it; `--flowing` (yellow) is only for the same two things on any other running node
- Status: `success`, `warning`, `destructive`, `info`, usually as `bg-success/15 text-success`
- `field` styles native inputs, selects and textareas; `eyebrow` is the small uppercase section label
- Nodes on the canvas are monochrome icons inside a shape. The shape says which palette group the node is in (Inputs: stadium, Processing: rounded square, Control flow: diamond, Output: circle) and the icon says which type; colour only reports state. `lib/node-types/visuals.ts` holds the icon, label and group for each type, and the canvas, palette, properties header and template badges all read from it, so a new node type needs an entry there
- Nodes are built with `NodeChrome` (`type`, `title`, optional `icon`, `meta`, `captionAbove` and custom `handles`). The caption shows the name and at most one line of run-time detail (`meta`); settings belong in the properties panel. Shapes are drawn by `components/nodes/node-shape.tsx`, and state styling lives under `.node-glyph` / `.node-shape` in `globals.css`
- Recharts needs literal colours; the ones in `components/history/trend-charts.tsx` mirror the tokens

## Current Project Status

### Phase 1 - Complete ✅
Multi-model LLM support, document processing, streaming, error recovery, and execution controls are fully implemented and tested.

Key features:
- 4 built-in LLM providers (OpenAI, Anthropic, Google AI, Ollama), plus OpenAI-compatible endpoints
- 15 listed hosted models, local Ollama models, and any typed model ID
- Document upload with PDF extraction
- Document chunking (fixed and semantic)
- Streaming token display
- Cost tracking
- Execution controls (pause, resume, cancel)
- Error recovery (retry, skip, abort)
- Visual execution state indicators

### Phase 2A - Complete ✅
Core orchestration features. Key features:
- Parallel execution (independent nodes execute concurrently)
- Router node (conditional branching based on keywords, sentiment, or LLM-as-Judge)
- JSON-field routing support

### Phase 2B - Complete ✅
Advanced router and loop features. Key features:
- LLM-as-Judge routing (agent-evaluated conditional branching)
- JSON-field routing (route based on structured output fields)
- Loop / iteration node support

### Phase 2C - Complete ✅
Memory, human oversight, and audit trail. Key features:
- **Memory system**: `MemoryManager` class with global and workflow-scoped namespaces; Memory node with write and read modes; agent Read Keys / Write Key; Memory Inspector in the Memory tab next to the console; Memory visualization overlay on the canvas
- **Human Review node**: Single and multi-reviewer support; approval rules (1-of-N, all-must-approve, M-of-N); edit-and-approve mode allowing reviewers to modify content before passing it downstream
- **Audit Trail**: `AuditLog` class recording router decisions, human reviews and memory writes; Audit trail tab next to the console with search; JSON export of the full audit log

### Phase 3 (Run History) - Complete ✅
SQLite-backed run history and observability. Key features:
- **Run auto-save**: Every completed run saved to local SQLite DB
- **History page** (`/history`): StatsBar, TrendCharts (recharts), RunTable with search/filter/pagination, RunDetailDrawer
- **Run export/import**: JSON round-trip for sharing runs
- **ObservabilityPanel**: Per-node timing, token counts, cost per provider (shown via Stats toolbar button)
- **AnnotationBar**: 👍/👎, 1–5 stars, freetext notes on a run or compare lane, in the History drawer — saved in SQLite, CSV export

### Phase 4 (Templates) - Complete ✅
Workflow template system. Key features:
- **Templates page** (`/templates`): Gallery of 11 built-in templates + user-saved templates
- **Save as Template**: Toolbar button saves current workflow to SQLite with name and description
- **TemplateCard**: Node-type badges, load and delete actions
- **Loads as a new workflow**: A template opens as a new saved workflow, so the one on the canvas is kept
- **Fresh IDs on load**: Node/edge IDs regenerated on each load to prevent collisions

### Future Phases
- **Phase 5**: Collaboration — shareable run URLs, multi-user annotations, hosted persistence (the hosted deployment setup is undecided)
- **Phase 6**: E2E testing infrastructure (Playwright) — deferred until product stabilised

## Development Notes

- Most components use `"use client"` directive; library modules (lib/) are server-safe
- Turbopack is enabled for dev and build (faster than Webpack)
- API keys stored in localStorage (plain text — authentication planned for Phase 5)
- Mock mode available for all agent nodes (no API keys required)
- The workflow canvas autosaves to IndexedDB in the browser (`lib/storage/workflow-db.ts`, `lib/store/workflow-persistence.ts`)
- Run history and templates persist to SQLite via better-sqlite3 (server-side, Next.js API routes)
- Streaming uses AsyncIterableIterator for memory-efficient token processing
- Cost tracking uses token counts and pricing table (`lib/providers/pricing.ts`)
- Independent nodes at the same DAG level execute in parallel (`Promise.allSettled` per level)
- Compare mode runs the same workflow against N providers concurrently (`runCompare` in `lib/execution/compare-runner.ts`); finished runs are saved to History (see "Compare runs in History")
