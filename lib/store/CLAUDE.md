# lib/store

The Zustand store, the run lifecycle, autosave of the canvas, and undo and redo. The root `CLAUDE.md` has the overview.

## Files

```
lib/store/
    workflow-store.ts   # Zustand store (primary app state)
    compare-run.ts      # Compare run lifecycle and saving (see lib/compare/CLAUDE.md)
    workflow-persistence.ts  # Autosave and restore of the canvas; open / new / rename / delete
    persistence-instance.ts  # The page's one persistence instance
    workflow-history.ts # Undo and redo of graph edits
    history-instance.ts # The page's one undo history
    graph-compare.ts    # sameItems (view state ignored), sameGraph (run state ignored too)
    undo-shortcut.ts    # Which key presses mean undo or redo
```

## State Management

Global state is managed by a **Zustand store** at `lib/store/workflow-store.ts` (`useWorkflowStore`). Key slices:
- `nodes` / `edges`: Workflow graph
- `executionStatus` / `executionControl`: Run lifecycle ref
- `logs`: Console output
- `compareMode` / `compareProviders` / `compareLogs`: Compare mode state
- `versionCompare`: set while Compare runs two versions of one agent's prompt in place of the model list. It holds references (the agent's id and two entry keys: version ids, or `current` for the unsaved text), never text. Read it only through `activeVersionCompare` (the pair resolved against the nodes, or null when it no longer stands) and `compareColumns` (what the Compare screen's columns are); a pair that stops resolving is ended only by the next run or by "Compare models", and until then the header says so and the columns are "Lane 1" and "Lane 2"; `setVersionCompare` switches the log columns between two and one per model, and `replaceWorkflow` and `setCompareMode(false)` end it (the second only when no run is going; a version compare whose screen was left during its run ends when that run ends or is cancelled), and its run stats go with it. `versionRun` is the resolved pair of the run in flight, set and cleared by `lib/store/compare-run.ts`: `activeVersionCompare` returns it during the run, so an edit made meanwhile does not rename the lanes that are streaming
- `runStats` / `statsOpen`: Observability panel
- `runMemory` / `runAuditLog`: Memory and audit log of the current (or last) single run, shown in the Memory and Audit trail tabs
- `runCalls`: What each model call of the current (or last) run was given (`ModelCall` in `types/model-call.ts`). Executors report a call with `recordModelCall` (`lib/execution/events.ts`), in mock mode too (a Score node's judge is kind `score-judge`); the properties panel shows them under "Model input" (`components/properties/model-calls.tsx`)
- `workflowName`: Editable name displayed in the header
- `canUndo` / `canRedo`: Whether the undo history has a step to go back or forward to. Kept by `lib/store/workflow-history.ts`; nothing else sets them
- `workflowId` / `saveError`: Id of the workflow on the canvas, and why the last autosave failed (null when saving works; the header shows "Not saved" otherwise)
- `currentError`: Error dialog state
- `settingsOpen`: Settings modal visibility

Components read from the store with selectors; `app/page.tsx` calls store actions directly for execution control. Pause lets the nodes that are running finish, then waits for resume; cancel aborts model requests in flight and resets every node to idle. The store's `run` / `pause` / `resume` / `cancel` actions own the whole run lifecycle: each run gets its own control object, and `cancel` detaches the run's event bridge immediately. Anything that swaps the canvas for another workflow (template load, import, restore from History, clear) goes through `replaceWorkflow`, which stops a run in flight and clears the console, stats, memory and audit trail. It gives the workflow a new `workflowId` unless one is passed (opening a saved workflow, or Clear, which empties the same workflow).

A single run saves its nodes to History as they are when it ends, except each agent's prompt, system prompt and version fields, which are saved as the agent executed with them (`lib/prompt-versions/ran-with.ts`): the values at the start of the run, or those read by `engine.getNode` when a failed agent is retried. This is what makes the version shown for a run in History the one that ran. `tests/lib/store/workflow-store-run.test.ts` covers an edit during a run and an edit before a retry.

The canvas is saved in the browser. `lib/store/workflow-persistence.ts` subscribes to the store, restores the workflow that was open last, and writes a copy without run state (`stripRunState`) to IndexedDB (`lib/storage/workflow-db.ts`) half a second after a change; it writes nothing for changes that are only run state, and waits for a run to finish. The database keeps a small summary row per workflow next to the full record, so the menu's list never loads document text. Changes that differ only in React Flow's view state (`selected`, `dragging`, `measured`) are not treated as changes at all. A write that fails leaves the workflow marked unsaved: on the canvas it is retried on the next change or flush, and the menu's `open` / `createNew` hold back (`'unsaved'`) unless told otherwise; once swapped away it is kept in memory and retried when a write works. On `pagehide` / hidden, `hide()` first puts unsaved changes in localStorage (`lib/storage/workflow-stash.ts`), because an IndexedDB write may not finish before the tab is gone; the next start writes them to the database if they are newer than the record. A change of `workflowId` is how it knows the canvas was swapped, and it writes what was pending under the previous id first. `components/workflow-persistence.tsx` starts it from the root layout, and `components/workflow-menu/` is the list of saved workflows in the header. Template load, import and restore from History therefore open as a new saved workflow. `tests/lib/store/workflow-persistence.test.ts` covers the save lifecycle with `fake-indexeddb`.

Undo and redo live in `lib/store/workflow-history.ts`, which subscribes to the store as autosave does; nothing that edits the graph knows about it. `sameGraph` (`lib/store/graph-compare.ts`) decides what is an edit: two graphs that differ only in view state or in what `stripRunState` removes are the same, so a run adds no step. A field a run writes to node data must therefore be in `RUN_STATE_FIELDS` (`lib/parseWorkflow.ts`), or every run becomes an undo step and the field is saved with the workflow (a Score node's `lastScore` and `scoreError` are there). Two settings double as run output and are handled by `stripRunState` itself: a write-mode Memory node's `keys` and `multiReview.decisions` on a Human Review node. A step is recorded with the graph as it was before the edit: a drag when it ends, store updates in the same tick as one step (React Flow deletes a node and its edges in two updates), and edits to one setting of one node (or moves of the same nodes, as a held arrow key makes) less than 500 ms apart as one step. Steps are kept without run state. Undo and redo put a snapshot back through `withRunStateFrom`, which keeps the run state, selection and measurements of items still on the canvas; they do nothing during a run, a compare run or a drag. A change of `workflowId` empties the history, so Clear (same id) can be undone and opening another workflow cannot. `components/workflow-history.tsx` starts it from the editor page and handles the shortcuts (`undoShortcut` in `lib/store/undo-shortcut.ts` leaves text fields alone, but not dropdowns or checkboxes, and does nothing while a dialog is open: it looks for `aria-modal="true"`, which `Dialog` in `components/ui/dialog.tsx` sets). `tests/lib/store/workflow-history.test.ts` covers it, and `tests/lib/store/workflow-store-run.test.ts` checks that running each built-in template adds no step.

The app also uses React Flow's built-in state management for viewport interactions (pan, zoom, drag).
