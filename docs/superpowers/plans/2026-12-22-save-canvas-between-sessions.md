# Save the Canvas Between Sessions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The workflow on the canvas is saved to the browser automatically, restored on load, and the user can keep several saved workflows and switch between them (issue #1).

**Architecture:** A small IndexedDB wrapper (`lib/storage/workflow-db.ts`) stores one record per workflow. A persistence module (`lib/store/workflow-persistence.ts`) subscribes to the Zustand store, restores the last-open workflow, and writes debounced, run-state-free copies. The store gains `workflowId`; `replaceWorkflow` gives every swapped-in workflow a new id unless one is passed. A header menu lists saved workflows.

**Tech Stack:** TypeScript, Zustand 5, raw IndexedDB API (no runtime dependency), `fake-indexeddb` (dev dependency, tests only), Vitest (node environment), React 19, Tailwind semantic tokens.

**Spec:** `docs/superpowers/specs/2026-12-22-save-canvas-between-sessions-design.md`

## Global Constraints

- Saved copies go through `stripRunState` (`lib/parseWorkflow.ts`); no run state is stored.
- Document content is stored with the workflow (records can exceed 10 MB). No localStorage for workflow data.
- `lib/` modules must not touch `indexedDB`, `window` or `document` at module load; only inside functions.
- A failed save or restore must never overwrite a saved record with an empty canvas, and must be visible to the user.
- No autosave write for changes that are only run state; no write before restore has finished.
- UI uses the semantic colour tokens (`bg-card`, `bg-popover`, `text-muted-foreground`, `primary`, `destructive`, …), never raw palette classes. Icons from `lucide-react`.
- Zustand state updates stay functional (`set(state => …)`) where they depend on previous state.
- Commit after each task; messages in the repo's style (`feat: …`, `docs: …`), ending with the session attribution line.
- Run `pnpm test`, `pnpm typecheck` and `pnpm lint` before each commit.

## Review Focus

1. **Two tabs open on the same workflow.** Each tab autosaves its own copy; the last write wins. Expected: no crash and no corrupted record. Not solved further (Task 2 test: a `put` from a second connection is read back whole).
2. **Canvas swapped within the debounce window.** User edits, then loads a template 100 ms later. Expected: the edit is saved to the old workflow, not lost and not written under the new id (Task 3 test).
3. **Template loaded before restore finishes.** Expected: the template stays on the canvas; restore does not replace it (Task 3 test).
4. **Deleting the workflow that is open, with unsaved edits pending.** Expected: it stays deleted; the pending write does not bring it back (Task 3 test).
5. **Storage unavailable or full** (private mode, quota). Expected: the editor works as before, "Not saved" shows, one console line, later successful save clears the marker (Task 3 test).

---

### Task 1: Store — `workflowId`, `saveError`, ids on swap

**Files:**
- Modify: `lib/store/workflow-store.ts` (state interface, `initialWorkflowState`, `replaceWorkflow`)
- Modify: `app/page.tsx` (`clearAll`)
- Test: `tests/lib/store/workflow-store.test.ts`

**Interfaces:**
- Produces, on `useWorkflowStore`:
  - `workflowId: string | null` (initial `null`)
  - `saveError: string | null` (initial `null`)
  - `setWorkflowId(id: string | null): void`
  - `setSaveError(message: string | null): void`
  - `replaceWorkflow(workflow: { nodes: TypedNode[]; edges: Edge[]; name?: string; id?: string }): void` — sets `workflowId` to `id ?? crypto.randomUUID()`; everything else as today.

- [ ] **Step 1: Write the failing tests** in `tests/lib/store/workflow-store.test.ts` (reuse the file's existing reset in `beforeEach`):

```ts
describe('workflow id', () => {
  it('gives a swapped-in workflow a new id', () => {
    getStore().replaceWorkflow({ nodes: [], edges: [] });
    const first = getStore().workflowId;
    getStore().replaceWorkflow({ nodes: [], edges: [], name: 'Other' });
    expect(first).toEqual(expect.any(String));
    expect(getStore().workflowId).toEqual(expect.any(String));
    expect(getStore().workflowId).not.toBe(first);
  });

  it('keeps the id it is given', () => {
    getStore().replaceWorkflow({ nodes: [], edges: [], id: 'wf-1' });
    expect(getStore().workflowId).toBe('wf-1');
  });
});
```

- [ ] **Step 2: Run** `pnpm test tests/lib/store/workflow-store.test.ts` — expected: FAIL (`workflowId` undefined).

- [ ] **Step 3: Implement** the interface above in `lib/store/workflow-store.ts`.

- [ ] **Step 4: Clear keeps the workflow.** In `app/page.tsx`, `clearAll` passes the current id: `replaceWorkflow({ nodes: [], edges: [], id: useWorkflowStore.getState().workflowId ?? undefined })`.

- [ ] **Step 5: Run** `pnpm test && pnpm typecheck` — expected: PASS.

- [ ] **Step 6: Commit** — `feat: every workflow on the canvas has an id`

---

### Task 2: IndexedDB storage for workflows

**Files:**
- Create: `lib/storage/workflow-db.ts`
- Test: `tests/lib/storage/workflow-db.test.ts`
- Modify: `package.json` (`pnpm add -D fake-indexeddb`)

**Interfaces:**
- Produces:

```ts
export interface SavedWorkflow {
  id: string
  name: string
  updatedAt: number // ms since epoch
  nodes: TypedNode[]
  edges: Edge[]
}
export interface SavedWorkflowSummary { id: string; name: string; updatedAt: number; nodeCount: number }

export interface WorkflowDb {
  list(): Promise<SavedWorkflowSummary[]>            // newest first
  get(id: string): Promise<SavedWorkflow | null>
  /** Writes the record and marks it as the last-open workflow, in one transaction */
  put(workflow: SavedWorkflow): Promise<void>
  rename(id: string, name: string): Promise<void>    // bumps updatedAt; no-op if the id is gone
  /** Deletes the record; clears last-open if it pointed at it */
  delete(id: string): Promise<void>
  getLastOpenId(): Promise<string | null>
  setLastOpenId(id: string | null): Promise<void>
}

/** Opens (and creates on first use) the database. Rejects when IndexedDB is unavailable. */
export function openWorkflowDb(factory?: IDBFactory): WorkflowDb
```

- Database name `agent-workflow-sandbox`, version 1. Object stores: `workflows` (keyPath `id`), `meta` (out-of-line keys; last-open id under key `lastOpenId`).
- `openWorkflowDb` must not open anything until the first method call; each method rejects with an `Error` if `factory ?? globalThis.indexedDB` is missing. The connection is opened once and reused.

- [ ] **Step 1: Add the dev dependency:** `pnpm add -D fake-indexeddb`

- [ ] **Step 2: Write the failing tests** in `tests/lib/storage/workflow-db.test.ts`. Each test builds a fresh factory: `import { IDBFactory } from 'fake-indexeddb'` and `openWorkflowDb(new IDBFactory())`. A helper `wf(id, name, updatedAt, nodeCount = 1)` builds a `SavedWorkflow` with `nodeCount` prompt nodes. Tests and assertions:

  - `put then get returns the record` — `get('a')` deep-equals what was put; `get('missing')` is `null`.
  - `list is newest first, with node counts` — put `a` (updatedAt 1, 2 nodes), `b` (updatedAt 3), `c` (updatedAt 2); `list()` equals `[{id:'b',name:'B',updatedAt:3,nodeCount:1},{id:'c',…,updatedAt:2,nodeCount:1},{id:'a',…,updatedAt:1,nodeCount:2}]`.
  - `put marks the workflow as last open` — after `put(a)` then `put(b)`, `getLastOpenId()` is `'b'`.
  - `rename changes the name and updatedAt, and nothing else` — nodes/edges unchanged, `name` is the new one, `updatedAt` greater than before; `rename('missing', 'x')` resolves and `list()` is unchanged.
  - `delete removes the record and clears last-open when it pointed at it` — put `a`, put `b`, `delete('b')`: `get('b')` null, `getLastOpenId()` null; then put `a`, put `b`, `delete('a')`: `getLastOpenId()` still `'b'`.
  - `keeps a large document whole` — a document node whose `data.content` is `'x'.repeat(6 * 1024 * 1024)` round-trips with the same length.
  - `a second connection sees and overwrites the same record` (Review Focus 1) — two `openWorkflowDb(sameFactory)` instances; put `a` from the first, put a changed `a` from the second; `get('a')` from the first deep-equals the second's record.
  - `rejects when IndexedDB is unavailable` — `openWorkflowDb(undefined)` with `vi.stubGlobal('indexedDB', undefined)`: `list()` rejects with an `Error`.

- [ ] **Step 3: Run** `pnpm test tests/lib/storage/workflow-db.test.ts` — expected: FAIL (module not found).

- [ ] **Step 4: Implement** `lib/storage/workflow-db.ts` with the raw IndexedDB API wrapped in promises. Resolve writes on the transaction's `complete` event, not the request's `success`.

- [ ] **Step 5: Run** `pnpm test tests/lib/storage/workflow-db.test.ts && pnpm typecheck` — expected: PASS.

- [ ] **Step 6: Commit** — `feat: IndexedDB storage for saved workflows`

---

### Task 3: Autosave, restore and workflow actions

**Files:**
- Create: `lib/store/workflow-persistence.ts`
- Test: `tests/lib/store/workflow-persistence.test.ts`

**Interfaces:**
- Consumes: `WorkflowDb`, `SavedWorkflow` (Task 2); `useWorkflowStore` with `workflowId`, `saveError`, `setWorkflowId`, `setSaveError`, `replaceWorkflow({ …, id? })` (Task 1); `stripRunState` from `lib/parseWorkflow.ts`.
- Produces:

```ts
export const AUTOSAVE_DELAY_MS = 500

export interface WorkflowPersistence {
  /** Resolves when the last-open workflow has been restored (or there was none) */
  ready: Promise<void>
  /** Writes pending changes now. Resolves when the write has finished; never rejects */
  flush(): Promise<void>
  /** Flushes, then puts a saved workflow on the canvas. False if it no longer exists */
  open(id: string): Promise<boolean>
  /** Flushes, then starts an empty workflow named "Untitled" */
  createNew(): Promise<void>
  /** Renames a saved workflow; the open one is renamed through the store */
  rename(id: string, name: string): Promise<void>
  /** Deletes a saved workflow; if it is the open one, the canvas becomes a new empty "Untitled" */
  remove(id: string): Promise<void>
  list(): Promise<SavedWorkflowSummary[]>
  /** Unsubscribes and drops timers. Pending changes are not written */
  stop(): void
}

export function startWorkflowPersistence(db: WorkflowDb, store?: typeof useWorkflowStore): WorkflowPersistence
```

**Behaviour to implement** (each line has a test below):

- *Restore.* On start: read `getLastOpenId()` and the record. If found **and** the store is still pristine (`nodes.length === 0 && workflowId === null`), `replaceWorkflow({ nodes, edges, name, id })`. If not restored and `workflowId` is still `null`, `setWorkflowId(crypto.randomUUID())`. A read error is reported like a save error (below) and the canvas stays as it is. The subscription starts only after this.
- *Dirty tracking.* A store subscription marks the workflow dirty when `nodes`, `edges` or `workflowName` change identity, and (re)starts a timer of `AUTOSAVE_DELAY_MS`.
- *Saving.* When the timer fires: if `executionStatus !== 'idle'`, do nothing yet (the subscription saves when the status returns to `idle`). Otherwise build `{ name, ...stripRunState({ nodes, edges }) }`, serialise it with `JSON.stringify`, and skip the write if the string equals the last one written or loaded for this id. Write only if the workflow has at least one node or a record for this id already exists (loaded, or written earlier). `updatedAt` is `Date.now()`.
- *Swap.* When `workflowId` changes and the previous workflow is dirty, write the previous workflow from the subscription's `prev` state immediately, under the previous id, before anything else.
- *Order.* Writes run one at a time, in the order they were requested (a promise chain).
- *Errors.* A failed write or read calls `setSaveError(message)` and, only when `saveError` was `null` before, appends one line to `logs`: ``⚠️ Could not save this workflow in the browser: ${message}``. The workflow stays dirty. A later successful write calls `setSaveError(null)`.
- *`remove(id)` of the open workflow:* discard its pending changes first, swap in the empty workflow, then delete the record.
- *`rename(id, name)` of the open workflow:* `setWorkflowName(name)` (autosave writes it); any other id: `db.rename`.

- [ ] **Step 1: Write the failing tests** in `tests/lib/store/workflow-persistence.test.ts`. Setup per test: `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })`, reset the store with `useWorkflowStore.setState({ ...initialWorkflowState, workflowId: null, saveError: null })`, a fresh `openWorkflowDb(new IDBFactory())`, and `stop()` in `afterEach`. Helpers: `node(id, type, data)` as in `workflow-store-run.test.ts`; `settle = async () => { await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS); await p.flush(); }`. Tests and assertions:

  - `saves the workflow after the delay` — start, await `ready`, `setNodes([prompt])`, `setWorkflowName('Mine')`; before the delay `db.list()` is `[]`; after `settle()`, `db.get(workflowId)` has `name: 'Mine'` and one node.
  - `does not save an empty, never-saved workflow` — start, `setWorkflowName('Empty')`, settle: `db.list()` is `[]`.
  - `saves without run state` — node data has `executionState: 'completed'`, edge has `animated: true`; saved node data has no `executionState`, saved edge has no `animated`.
  - `does not write when only run state changed` — save once; spy on `db.put`; `setNodes` with the same nodes plus `executionState: 'completed'`; settle: `put` not called again.
  - `waits for a run to finish` — `setExecutionStatus('running')`, change a node's text, advance the delay: no write; `setExecutionStatus('idle')`, settle: saved text is the new one.
  - `restores the last-open workflow` — `db.put` a record `a` with one node; start; await `ready`: store has `workflowId: 'a'`, its name and node.
  - `starts empty with a fresh id when nothing is saved` — after `ready`, `nodes` is `[]` and `workflowId` is a string.
  - `does not write before restore has finished` — `db.put(a)`; start and, without awaiting `ready`, nothing else; spy on `db.put`; await `ready`, settle: `put` not called and `db.get('a')` still has its node.
  - `restore does not replace a workflow loaded meanwhile` (Review Focus 3) — `db.put(a)`; start; before awaiting `ready`, `replaceWorkflow({ nodes: [t], edges: [], name: 'Template' })`; await `ready`: store name is `'Template'`, `workflowId` is not `'a'`.
  - `saves pending changes to the old workflow when the canvas is swapped` (Review Focus 2) — after `ready`, `setNodes([prompt])`; note `oldId`; without advancing timers, `replaceWorkflow({ nodes: [t], edges: [], name: 'Template' })`; `await p.flush()`: `db.get(oldId)` has the prompt node; after settle, `db.get(newId)` has name `'Template'`; `db.list()` has length 2.
  - `clear keeps the same saved workflow` — save one node; `replaceWorkflow({ nodes: [], edges: [], id: workflowId })`; settle: `db.list()` has length 1 with `nodeCount: 0`.
  - `open puts a saved workflow on the canvas` — two records `a`, `b`; `await p.open('a')` is `true`, store has `a`'s nodes and `workflowId: 'a'`; `await p.open('gone')` is `false` and the store is unchanged.
  - `createNew starts an empty Untitled workflow and keeps the old one` — save one; `createNew()`; store `nodes` `[]`, `workflowName` `'Untitled'`, new id; `db.list()` length 1.
  - `rename of the open workflow goes through the store` — `rename(workflowId, 'New name')`; `workflowName` is `'New name'`; after settle the record's name is `'New name'`. And `rename('b', 'B2')` for another record changes it in the db without touching the store.
  - `removing the open workflow does not bring it back` (Review Focus 4) — save one node; change it (dirty, no settle); `await p.remove(id)`; settle: `db.get(id)` is `null`, `db.list()` is `[]`, store `nodes` is `[]` and `workflowId` differs from `id`.
  - `reports a failed save once and recovers` (Review Focus 5) — `vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('quota'))`; change, settle: `saveError` is `'quota'`, `logs` has exactly one line containing `Could not save this workflow in the browser: quota`; change again, settle: `saveError` is `null`, record saved, still exactly one such log line.
  - `stop ends autosave` — `stop()`, change, advance: `db.list()` is `[]`.

- [ ] **Step 2: Run** `pnpm test tests/lib/store/workflow-persistence.test.ts` — expected: FAIL (module not found).

- [ ] **Step 3: Implement** `lib/store/workflow-persistence.ts` to the behaviour list above.

- [ ] **Step 4: Run** `pnpm test && pnpm typecheck && pnpm lint` — expected: PASS.

- [ ] **Step 5: Commit** — `feat: autosave and restore the workflow on the canvas`

---

### Task 4: Start persistence in the app; saved-workflows menu

**Files:**
- Create: `lib/store/persistence-instance.ts`
- Create: `components/workflow-persistence.tsx`
- Create: `components/workflow-menu/index.tsx`
- Modify: `app/layout.tsx` (mount `<WorkflowPersistence />` next to `<Nav />`)
- Modify: `components/header.tsx` (menu button after the name input; "Not saved" marker)
- Modify: `app/templates/page.tsx` (remove the replace-canvas confirmation)

**Interfaces:**
- Consumes: `startWorkflowPersistence`, `WorkflowPersistence` (Task 3); `openWorkflowDb` (Task 2); `saveError`, `workflowId` (Task 1).
- Produces: `getWorkflowPersistence(): WorkflowPersistence` in `lib/store/persistence-instance.ts` — creates the one instance on first call in the browser (`startWorkflowPersistence(openWorkflowDb())`) and returns the same one afterwards; throws if called on the server.

- [ ] **Step 1: `lib/store/persistence-instance.ts`** as described. One instance for the life of the page, so React strict mode's double effect does not start two.

- [ ] **Step 2: `components/workflow-persistence.tsx`** — a `'use client'` component that renders nothing. In an effect: call `getWorkflowPersistence()`, and flush on `visibilitychange` when `document.visibilityState === 'hidden'` and on `pagehide`; remove the listeners on unmount (do not `stop()` the instance). Mount it in `app/layout.tsx` so it also runs on `/templates` and `/history`.

- [ ] **Step 3: `components/workflow-menu/index.tsx`** — a button (lucide `ChevronsUpDown`, `aria-label="Saved workflows"`, `aria-expanded`) that opens a popover under the workflow name:
  - On open, load `getWorkflowPersistence().list()`; reload after every action.
  - First row: **New workflow** (lucide `Plus`) → `createNew()`, closes the menu.
  - Then one row per saved workflow, newest first: name (truncated), `{n} nodes · {relative time}` in `text-muted-foreground`, the open one marked with a lucide `Check` and `aria-current`. Clicking a row → `open(id)`, closes the menu.
  - Each row has **Rename** (lucide `Pencil`; turns the name into an input, Enter saves a non-empty trimmed name, Escape cancels) and **Delete** (lucide `Trash2`; the row asks "Delete?" with **Delete** in `destructive` and **Cancel**, no browser `confirm()`).
  - Empty list: "No saved workflows yet. A workflow is saved once it has a node."
  - Closes on Escape and on a click outside. Container `bg-popover border border-border rounded-md shadow-lg`, width 320 px, list scrolls after `max-h-80`.
  - Relative time: "just now" under a minute, then "N min ago", "N h ago", then the date via `toLocaleDateString()`.

- [ ] **Step 4: Header.** Put `<WorkflowMenu />` directly after the name input in `components/header.tsx`. When `saveError` is set, show a `bg-warning/15 text-warning` chip "Not saved" with `title={saveError}` before the node count.

- [ ] **Step 5: Templates page.** In `app/templates/page.tsx`, `handleLoad` calls `applyWorkflow` directly; delete the `pendingWorkflow` state and its confirmation `Dialog`, and any import that becomes unused.

- [ ] **Step 6: Run** `pnpm test && pnpm typecheck && pnpm lint && pnpm build` — expected: PASS.

- [ ] **Step 7: Verify in the browser** (`pnpm dev`, `http://localhost:3000`):
  1. Drop two nodes, connect them, name the workflow; reload → same canvas and name.
  2. Upload a text file to a Document node; reload → the content preview is still there.
  3. Run it in mock mode; reload → nodes are idle, no green borders.
  4. Load a template from `/templates` → no confirmation; the menu lists both workflows; switch back to the first → it is intact.
  5. Rename and delete from the menu, including the open workflow; reload after deleting the open one → empty canvas.
  6. Clear → canvas empties, the menu still shows one entry for it with 0 nodes.
  7. Restore a run from `/history` → opens as a new entry.

- [ ] **Step 8: Commit** — `feat: saved workflows menu in the header (#1)`

---

### Task 5: Documentation

**Files:**
- Modify: `docs/guide/canvas.md` (line 70 paragraph; new section)
- Modify: `docs/guide/templates.md` (if it mentions the replace-canvas warning)
- Modify: `README.md` (line 68 limitation; line 77 roadmap sentence)
- Modify: `CLAUDE.md` (State Management slices; `lib/storage` and `lib/store` in the tree; "Ephemeral canvas" under Known Limitations; "Workflow canvas is ephemeral" under Development Notes; Phase 4 "Confirmation dialog" bullet)
- Modify: `docs/TESTING_GUIDE.md` (add the seven checks from Task 4 Step 7 as a scenario)

- [ ] **Step 1: `docs/guide/canvas.md`.** Add a section `## Saved workflows` covering: the workflow is saved in this browser automatically once it has a node, uploaded documents included; results of a run are not; the menu next to the name (new, switch, rename, delete); templates, imports and restores from History open as a new workflow; the data lives in this browser only, so clearing site data removes it and Export JSON is the way to move a workflow elsewhere; "Not saved" means the browser refused storage. Replace the last sentence of the Export/Import paragraph (line 70) with a link to `#saved-workflows`.

- [ ] **Step 2: `README.md`, `CLAUDE.md`, `docs/guide/templates.md`, `docs/TESTING_GUIDE.md`** as listed under Files. In `CLAUDE.md`, replace both "ephemeral" notes with one line each saying the canvas autosaves to IndexedDB in the browser (`lib/storage/workflow-db.ts`, `lib/store/workflow-persistence.ts`) and is not shared between browsers; add `workflowId` / `saveError` to the store slices; note that `replaceWorkflow` gives the workflow a new id unless one is passed.

- [ ] **Step 3: Run** `pnpm test` (the guide link checker in `tests/lib/docs/guides.test.ts`) — expected: PASS.

- [ ] **Step 4: Commit** — `docs: saved workflows`
