import { useWorkflowStore } from './workflow-store';
import { sameGraph, type Graph } from './graph-compare';
import { withRunStateFrom } from '@/lib/parseWorkflow';

/** How many steps can be undone; the oldest is dropped past this */
export const HISTORY_LIMIT = 100;
/** Edits to one node's settings closer together than this are one step (a burst of typing) */
export const MERGE_WINDOW_MS = 500;

export interface WorkflowHistory {
  /** False when there was nothing to undo or a run is in progress */
  undo(): boolean;
  redo(): boolean;
  /** Unsubscribes; for tests */
  stop(): void;
}

type Store = typeof useWorkflowStore;

const graphOf = (state: Graph): Graph => ({ nodes: state.nodes, edges: state.edges });

/**
 * The id of the node whose settings are the only difference between two
 * graphs, or null when the change is anything else.
 */
function editedNode(before: Graph, after: Graph): string | null {
  if (before.nodes.length !== after.nodes.length) return null;
  if (!sameGraph({ nodes: [], edges: before.edges }, { nodes: [], edges: after.edges })) return null;
  let edited: string | null = null;
  for (let i = 0; i < before.nodes.length; i++) {
    const from = before.nodes[i];
    const to = after.nodes[i];
    if (from === to) continue;
    if (from.id !== to.id) return null;
    if (sameGraph({ nodes: [from], edges: [] }, { nodes: [to], edges: [] })) continue;
    // Anything but `data` (a move, a change of type) is not typing
    const withNewData = { ...from, data: to.data } as typeof from;
    if (edited !== null || !sameGraph({ nodes: [withNewData], edges: [] }, { nodes: [to], edges: [] })) return null;
    edited = to.id;
  }
  return edited;
}

/**
 * Undo and redo for the workflow on the canvas. Subscribes to the store, as
 * autosave does, and records the graph as it was before each edit; a run, a
 * selection or a node being measured is not an edit (`sameGraph`). Nothing
 * that edits the graph needs to know about it.
 */
export function startWorkflowHistory(store: Store = useWorkflowStore): WorkflowHistory {
  let undoStack: Graph[] = [];
  let redoStack: Graph[] = [];
  /** The graph as of the last recorded step: what the next step goes back to */
  let committed = graphOf(store.getState());
  /** True while undo or redo is writing to the store */
  let restoring = false;
  /** True until the end of the tick a step was recorded in: one action can update the store more than once */
  let stepOpen = false;
  /** The node the last step edited, for merging a burst of typing */
  let lastEdit: { nodeId: string; at: number } | null = null;

  const publish = () => {
    const canUndo = undoStack.length > 0;
    const canRedo = redoStack.length > 0;
    const state = store.getState();
    if (state.canUndo !== canUndo || state.canRedo !== canRedo) store.setState({ canUndo, canRedo });
  };

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.workflowId !== prev.workflowId) {
      // Another workflow is on the canvas: its history starts here
      undoStack = [];
      redoStack = [];
      committed = graphOf(state);
      lastEdit = null;
      stepOpen = false;
      publish();
      return;
    }
    if (restoring) return;
    if (state.nodes === prev.nodes && state.edges === prev.edges) return;
    // A drag becomes a step when it ends, against the graph it started from
    if (state.nodes.some(node => (node as { dragging?: boolean }).dragging)) return;

    const next = graphOf(state);
    if (sameGraph(committed, next)) {
      committed = next;
      return;
    }

    const now = Date.now();
    const nodeId = editedNode(committed, next);
    const moreTyping = nodeId !== null && lastEdit?.nodeId === nodeId && now - lastEdit.at < MERGE_WINDOW_MS;
    if (!stepOpen && !moreTyping) {
      undoStack.push(committed);
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      stepOpen = true;
      queueMicrotask(() => { stepOpen = false; });
      lastEdit = nodeId === null ? null : { nodeId, at: now };
    } else if (lastEdit) {
      // Part of the step before it. Typing keeps the step open; anything else ends the burst
      lastEdit = nodeId === lastEdit.nodeId ? { nodeId, at: now } : null;
    }
    redoStack = [];
    committed = next;
    publish();
  });

  const busy = () => {
    const { executionStatus, compareControls, nodes } = store.getState();
    const active = (status: string) => status === 'running' || status === 'paused';
    return (
      active(executionStatus) ||
      compareControls.some(control => active(control.current)) ||
      nodes.some(node => (node as { dragging?: boolean }).dragging)
    );
  };

  /** Moves one step: the graph on the canvas goes onto `to`, the top of `from` onto the canvas */
  const step = (from: Graph[], to: Graph[]): boolean => {
    if (from.length === 0 || busy()) return false;
    const snapshot = from.pop()!;
    to.push(committed);

    const current = store.getState();
    const restored = withRunStateFrom(snapshot, graphOf(current));
    const selectionGone =
      current.selectedId !== null && !restored.nodes.some(node => node.id === current.selectedId);

    restoring = true;
    try {
      store.setState({ ...restored, ...(selectionGone && { selectedId: null }) });
    } finally {
      restoring = false;
    }
    committed = graphOf(store.getState());
    lastEdit = null;
    stepOpen = false;
    publish();
    return true;
  };

  return {
    undo: () => step(undoStack, redoStack),
    redo: () => step(redoStack, undoStack),
    stop: unsubscribe,
  };
}
