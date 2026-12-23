# Undo and redo in the editor

Issue: #2. Approved 2026-12-22.

## Intent

There is no undo. A node or edge deleted by mistake cannot be brought back, and neither can a cleared canvas. Undo and redo make editing safe to experiment with.

## Goals

- Undo and redo for adding, deleting, moving and connecting nodes, for property edits, and for Clear.
- Cmd/Ctrl+Z to undo, Shift+Cmd/Ctrl+Z to redo, and two toolbar buttons.
- A drag is one step. A burst of typing is one step.

## Non-goals

- History that survives a reload. It lives in memory.
- Undoing a workflow rename.
- Undoing across workflows: switching workflow, loading a template, importing and restoring from History start a fresh history.
- Undoing anything a run did. History covers the graph only.

## Anti-goals

- A run must never add a step to the history, and undo must never be possible while a run is in progress.
- Undo must not wipe the results of the last run from nodes that are still on the canvas.
- Selecting, measuring or mid-drag movement must not create steps.

## Constraints

- User edits and the runner both write through `setNodes` / `setEdges`, so history cannot record every store change. It has to tell graph changes from run state.
- Autosave (`lib/store/workflow-persistence.ts`) already does this: `stripRunState` removes run fields, and `sameItems` ignores `selected`, `dragging` and `measured`. History uses the same rules, so the comparison helpers move to a shared module rather than being copied.
- A change of `workflowId` is how a canvas swap is recognised. Clear keeps the same `workflowId`.

## Approaches

1. **A history module that subscribes to the store (chosen).** Like autosave, it watches `nodes` / `edges`, ignores changes that are only run state or view state, and keeps snapshots of the graph. Edit sites are untouched. Snapshots share unchanged node objects with the store, so a step costs little even with large documents on the canvas.
2. **An undo middleware library (zundo).** It wraps the whole store and records every change, so it would need the same filtering to keep run state out, plus a dependency. No gain over (1).
3. **Per-action commands with inverses.** Precise, but every place that edits the graph (viewport handlers, each properties panel, the Mock / Live switch) would have to be rewritten to issue commands, and new edit sites would silently be left out.

## Design

- **Module:** `lib/store/workflow-history.ts`, started once next to autosave. It exposes `undo()`, `redo()`, and `canUndo` / `canRedo` for the toolbar.
- **Recording:** on a store change where the graph differs (run state and view state ignored), the graph as it was before the change is pushed onto the undo stack and the redo stack is emptied.
- **Grouping:**
  - Nothing is recorded while any node has `dragging` set; the step is recorded when the drag ends, with the pre-drag graph.
  - Consecutive changes that touch only the same setting of the same single node and arrive within about 500 ms of each other merge into one step (per setting rather than per node since the follow-up). So do consecutive position-only changes to the same nodes within the same window (a held arrow key; added after review), and store updates made in the same tick (React Flow deletes a node and its edges in two updates).
- **Limit:** 100 steps; the oldest is dropped.
- **Undo / redo:** restores the snapshot's nodes and edges. For a node that exists both now and in the snapshot, the current run fields (`executionState`, `executionError`, output previews and the like, whatever `stripRunState` removes) are kept. The restore itself is not recorded as a new step.
- **Clear:** stays on the same `workflowId`, so it is an ordinary step and can be undone.
- **Canvas swap:** a change of `workflowId` empties both stacks.
- **Runs:** while `executionStatus` is `running` or `paused`, `undo()` and `redo()` do nothing and the buttons are disabled. Edits made while the run waits at the error panel are still recorded and can be undone once the run ends.
- **Shortcuts:** a `keydown` listener on the editor page. When focus is in a text input, textarea or contenteditable element, the event is left alone so the browser's own text undo works. (Amended after review: a select, checkbox or other control with no text undo of its own does not block the shortcut.) Ctrl+Y also redoes on Windows / Linux. While a modal dialog is open the shortcut does nothing to the workflow (added in the follow-up).
- **Toolbar:** Undo and Redo icon buttons with titles that name the shortcut, disabled when there is nothing to undo or redo or a run is in progress.
- **Selection:** if the selected node no longer exists after a restore, the selection is cleared.

## Left to the builder

- Where the shared comparison helpers live and what they are called.
- The exact merge window and how "same single node" is detected.
- Whether `canUndo` / `canRedo` are store fields or a small separate store.
- Tests: recording, grouping (drag, typing), the limit, run state kept on restore, no steps from a run, Clear undone, stacks emptied on swap. Extend the existing store tests where a run is involved.
- Docs: `docs/guide/canvas.md`, `README.md` roadmap line, `CLAUDE.md`, `docs/TESTING_GUIDE.md`.
