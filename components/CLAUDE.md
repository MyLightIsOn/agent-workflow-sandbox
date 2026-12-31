# components

Conventions for the canvas, the console and node state. The theme and how nodes are drawn are under "Visual Design" in the root `CLAUDE.md`, which also maps the directories here.

## React Flow Integration

The app uses `@xyflow/react` (v12.x) for the visual canvas:
- `ReactFlowProvider` wraps entire app in `app/page.tsx`
- `useReactFlow` hook in ViewPort provides `screenToFlowPosition` for drop handling
- Node positions are absolute coordinates, managed by React Flow
- Handle convention: input (target) on the left edge, output (source) on the right edge. A node in the Inputs group (Prompt, Document) has no input handle: it starts a flow and reads nothing, so nothing can be connected into it (`NodeChrome` leaves it out by group). Handles are neutral grey; they turn blue on hover, and every input turns blue while a connection is being dragged. The branch a router or loop took turns green. Router routes leave from the right, with the default route at the bottom; Loop has `continue` on the right and `exit` at the bottom. `NodeChrome` keeps the older handle ids (`top-source`, `bottom-target`, …) as invisible, non-connectable handles so saved workflows still render
- Nodes are positioned by their centre (`nodeOrigin` in `components/viewport/index.tsx`), so shapes of different sizes line up; template positions are centres. Branch names (router routes, loop `continue` / `exit`) are drawn as edge labels, derived in the viewport and never saved. So are the marching ants on edges that feed a node while it runs (`flowingEdgeIds` in `lib/execution/flowing-edges.ts`, styled by `.edge--flowing`: purple into an agent, yellow into any other node). The edge returning from a loop body to its loop is drawn by `components/viewport/loop-back-edge.tsx`, also derived in the viewport

## Drag-and-Drop Flow

1. User drags PaletteItem from left sidebar (`components/palette-item/`)
2. Palette item encodes node type + metadata in `dataTransfer`
3. ViewPort's `onDrop` handler (`components/viewport/index.tsx`):
   - Passes `event.clientX/clientY` straight to `screenToFlowPosition` (it already accounts for the canvas offset) and centres the card header under the cursor
   - Generates unique ID
   - Creates new node with default data
   - Adds to nodes array

## Console Markdown
`formatLog` (`components/console/format-log.tsx`) renders the model text of an agent line or the Final line as markdown when `consoleMarkdown` is on in the store and `looksLikeMarkdown` says so (`lib/console/log-parts.ts`). The check is strict on purpose: code returned as plain text must not be rendered. Everything else is shown as logged.

## Console Auto-Scroll Behavior
The console (`components/console/index.tsx`) implements smart auto-scrolling:
- Auto-scrolls during streaming to show latest output
- Detects manual user scrolling and disables auto-scroll
- Re-enables auto-scroll when user scrolls to bottom
- Uses `scrollHeight - scrollTop - clientHeight < 1` threshold (4 px in compare columns)

## State Update Batching
When updating node states during execution:
```typescript
setNodes(nodes => nodes.map(n =>
  n.id === nodeId
    ? { ...n, data: { ...n.data, executionState: 'executing' } }
    : n
));
```
Always use functional updates for React state to ensure latest state is used.

## Prompt versions

`components/prompt-versions/version-bar.tsx` is the line under an agent's Prompt field (label, Save version, History) and `version-dialog.tsx` is the list of versions with the diff and Restore. Both only render what `lib/prompt-versions/` returns and change the node through the panel's `onChange`, so a save or a restore is one undo step. The dialog is mounted only while open, so what was selected is forgotten when it closes. Its **Run side by side** button calls `startVersionCompareRun` with the entry under "Compare with" on the left and the selected one on the right, (`sideBySidePair`, which gives nothing for two entries with the same text), and is not rendered in the demo. While a version compare is on, `components/header.tsx` shows `toolbar/version-compare-bar.tsx` in place of the model pickers, and the page gives the compare console `compareColumns` (the version labels, with the agent's name as each column's `detail`). `Dialog` (`ui/dialog.tsx`) carries the class `nokey`, which makes React Flow ignore keys pressed inside any dialog (Backspace would delete the selected node). `components/diff-tokens.tsx` renders one side of a word diff for the dialog and for the compare console's overlay.
