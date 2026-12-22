# Save the canvas between sessions

Issue: #1. Status: approved 2026-12-22.

## Intent

The workflow on the canvas lives only in the Zustand store, so a refresh or a closed tab loses it unless the user exported JSON or saved a template first. The canvas should survive a reload, and the user should be able to keep several workflows in the browser and move between them.

## Goals

- The current workflow (nodes, edges, name) is saved automatically and restored on load.
- A list of saved workflows in the header: switch, create, rename, delete.
- Saved copies carry no run state, the same as JSON export (`stripRunState`).
- Uploaded document text is saved with the workflow, so a restored Document node still has its content.

## Non-goals

- Syncing between browsers or devices, or storing workflows on the server.
- Version history of a workflow, or undo (issue #2).
- Changing templates. They stay in SQLite as reusable starting points; saved workflows are working copies.
- Saving run output, console, memory or audit trail.

## Anti-goals

- Losing work silently: a failed save or a failed restore must be visible, and must never overwrite a good saved copy with an empty canvas.
- Empty "Untitled" entries piling up in the list.

## Constraints

- Document content can be up to 10 MB per node. localStorage holds about 5 MB per origin, so it cannot be the store.
- Everything that swaps the canvas already goes through `replaceWorkflow` in `lib/store/workflow-store.ts`.
- `lib/` modules must stay importable on the server (no IndexedDB access at module load).

## Approaches

1. **Everything in IndexedDB, one record per workflow (chosen).** One store, no size problem, a restored workflow is complete. Costs an async API and a fake IndexedDB in tests.
2. **localStorage for the graph, IndexedDB for document content.** Two stores to keep consistent, and a workflow record that is incomplete on its own. No benefit over 1 once IndexedDB is in use at all.
3. **localStorage only, document content left out.** Simplest, but a restored workflow has empty Document nodes and fails on Run. Rejected.
4. **Server-side, in SQLite next to templates.** Would survive clearing browser data, but the issue asks for the browser, and it works against the hosted read-only demo (#3), where the SQLite file has no persistent disk.

## Design

### Storage

A module in `lib/storage/` wraps one IndexedDB database with an object store of workflow records, and a second store with one small summary row per workflow (id, name, updatedAt, node count) so that listing does not load document text:

```ts
interface SavedWorkflow {
  id: string
  name: string
  updatedAt: number   // ms since epoch
  nodes: TypedNode[]  // after stripRunState
  edges: Edge[]
}
```

Operations: list (id, name, updatedAt, node count; newest first), get, put, rename, delete. The id of the workflow that was open last is kept in a second object store of the same database, so it is written in the same transaction as the workflow.

### Store

The store gains `workflowId: string | null`, the id of the workflow on the canvas. Every workflow has an id from the moment it is on the canvas (null only before persistence has started); whether a record exists for it yet is the persistence layer's business. A swap of the canvas therefore always changes the id, which is how pending changes to the previous workflow are flushed before it is replaced.

- **Autosave.** A store subscription watches nodes, edges and name and writes the current workflow after a short debounce. Changes that are only run state (execution states during a run) must not cause a write: compare the stripped graph, or skip while a run is in progress and save when it ends. A workflow is first saved when it has at least one node. Pending changes are flushed when the page is hidden.
- **Restore.** On load of the editor, the last-open workflow is read and put on the canvas. If there is none, or it is gone, the canvas starts empty as today. Autosave does not start until restore has finished, so an empty canvas cannot overwrite the saved copy.
- **Template load, import, restore from History** open as a new saved workflow instead of overwriting the current one. The "replace canvas?" confirmation on template load is removed, since nothing is lost.
- **Clear** empties the current workflow in place (same id).
- **Switching** flushes the current workflow, then loads the other through `replaceWorkflow`, so a run in flight is stopped and run panels are cleared.
- **Delete** of the open workflow leaves an empty, unsaved canvas.

### Header

The workflow name stays an editable field; editing it renames the saved workflow through autosave. Next to it, a menu button opens the list of saved workflows, newest first, each with its name, node count and when it was last changed, with rename and delete on each row and "New workflow" at the top. Delete asks for confirmation. Styling uses the semantic tokens from `app/globals.css`.

### Errors

A failure to read (restore, the list) or to rename or delete is reported in the console panel under its own wording and does not mark the open workflow as unsaved. A failed save (quota, private mode without IndexedDB) shows a "Not saved" marker next to the workflow name and logs one line to the console panel; the line does not repeat on every change. A record that cannot be read on restore is left in place and reported; the canvas starts empty and unsaved.

### Tests

Unit tests for the storage module (with a fake IndexedDB) and for the store's save lifecycle: debounce, no write for run-state-only changes, no write before restore, first save on first node, new id on template load and import, same id on clear. Docs: a section in the user guide, and the "Ephemeral canvas" notes in `CLAUDE.md` and `README.md` updated.

## Left to the builder

- Database, store and key names; debounce length.
- Whether to use a small IndexedDB helper library or the raw API.
- The exact menu component (an existing shadcn/ui one if it fits).
- How autosave tells run-state-only changes apart.

## Added after the branch review

- A write that fails is retried: on the next change or flush for the workflow on the canvas, and when a later write works for one that was swapped away. Opening a workflow whose write failed shows its unsaved changes, not its older record.
- The menu does not switch away from a workflow that could not be saved without asking.
- When the page is hidden or closed, unsaved changes are first written synchronously to localStorage (when they fit) and recovered on the next start if they are newer than the saved record.
- React Flow view state (`selected`, `dragging`, `measured`) is neither saved nor treated as a change.
- An imported file without a name is named after the file.
