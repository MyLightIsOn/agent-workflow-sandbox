import { useWorkflowStore } from './workflow-store';
import { changedSettings, sameGraph, type Graph } from './graph-compare';
import { stripRunState, withRunStateFrom } from '@/lib/parseWorkflow';

/** How many steps can be undone; the oldest is dropped past this */
export const HISTORY_LIMIT = 100;
/** Edits to one setting of a node, or moves of the same nodes, closer together than this are one step */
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

const alone = (node: Graph['nodes'][number]): Graph => ({ nodes: [node], edges: [] });

/**
 * Names an edit that can go on for a while, so the next one like it joins the
 * same step: typing in one setting of a node (`data:<id>:<setting>`), or nudging
 * the same nodes with the arrow keys (`move:<ids>`). Null for any other change.
 */
function continuousEdit(before: Graph, after: Graph): string | null {
  if (before.nodes.length !== after.nodes.length) return null;
  if (!sameGraph({ nodes: [], edges: before.edges }, { nodes: [], edges: after.edges })) return null;
  const edited: string[] = [];
  let settings: string[] = [];
  const moved: string[] = [];
  for (let i = 0; i < before.nodes.length; i++) {
    const from = before.nodes[i];
    const to = after.nodes[i];
    if (from === to) continue;
    if (from.id !== to.id) return null;
    if (sameGraph(alone(from), alone(to))) continue;
    if (sameGraph(alone({ ...from, data: to.data } as typeof from), alone(to))) {
      edited.push(to.id);
      settings = changedSettings(from, to);
    }
    else if (sameGraph(alone({ ...from, position: to.position } as typeof from), alone(to))) moved.push(to.id);
    else return null;
  }
  if (edited.length === 1 && moved.length === 0) return `data:${edited[0]}:${settings.join(',')}`;
  if (moved.length > 0 && edited.length === 0) return `move:${moved.join(',')}`;
  return null;
}

/**
 * Undo and redo for the workflow on the canvas. Subscribes to the store, as
 * autosave does, and records the graph as it was before each edit; a run, a
 * selection or a node being measured is not an edit (`sameGraph`). Nothing
 * that edits the graph needs to know about it.
 */
export function startWorkflowHistory(store: Store = useWorkflowStore): WorkflowHistory {
  /** Without run state, so a step does not hold on to the output of a run long gone */
  let undoStack: Graph[] = [];
  let redoStack: Graph[] = [];
  /** The graph as of the last recorded step: what the next step goes back to */
  let committed = graphOf(store.getState());
  /** True while undo or redo is writing to the store */
  let restoring = false;
  /** True until the end of the tick a step was recorded in: one action can update the store more than once */
  let stepOpen = false;
  /** The continuous edit the last step was, for merging a burst of typing or a held arrow key */
  let lastEdit: { kind: string; at: number } | null = null;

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
    const kind = continuousEdit(committed, next);
    const more = kind !== null && lastEdit?.kind === kind && now - lastEdit.at < MERGE_WINDOW_MS;
    if (!stepOpen && !more) {
      undoStack.push(stripRunState(committed));
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      stepOpen = true;
      queueMicrotask(() => { stepOpen = false; });
      lastEdit = kind === null ? null : { kind, at: now };
    } else if (lastEdit) {
      // Part of the step before it. More of the same keeps the burst going; anything else ends it
      lastEdit = kind === lastEdit.kind ? { kind, at: now } : null;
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
    to.push(stripRunState(committed));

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
