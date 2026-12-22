/**
 * Keeps the workflow on the canvas saved in the browser.
 *
 * Restores the workflow that was open last, then writes a copy without run
 * state a moment after each change. Every swap of the canvas changes
 * `workflowId` (see `replaceWorkflow`), which is how changes still pending for
 * the previous workflow get written under its own id first.
 */
import type { Edge } from '@xyflow/react';
import type { TypedNode } from '@/types';
import { stripRunState } from '@/lib/parseWorkflow';
import type { SavedWorkflowSummary, WorkflowDb } from '@/lib/storage/workflow-db';
import { useWorkflowStore } from './workflow-store';

export const AUTOSAVE_DELAY_MS = 500;

export interface WorkflowPersistence {
  /** Resolves when the last-open workflow has been restored (or there was none) */
  ready: Promise<void>;
  /** Writes pending changes now. Resolves when the write has finished; never rejects */
  flush(): Promise<void>;
  /** Flushes, then puts a saved workflow on the canvas. False if it no longer exists */
  open(id: string): Promise<boolean>;
  /** Flushes, then starts an empty workflow named "Untitled" */
  createNew(): Promise<void>;
  /** Renames a saved workflow; the open one is renamed through the store */
  rename(id: string, name: string): Promise<void>;
  /** Deletes a saved workflow; if it is the open one, the canvas becomes a new empty "Untitled" */
  remove(id: string): Promise<void>;
  /** Newest first. Null when the browser's storage could not be read */
  list(): Promise<SavedWorkflowSummary[] | null>;
  /** Unsubscribes and drops timers. Pending changes are not written */
  stop(): void;
}

interface Snapshot {
  id: string | null;
  name: string;
  nodes: TypedNode[];
  edges: Edge[];
}

const snapshotOf = (state: { workflowId: string | null; workflowName: string; nodes: TypedNode[]; edges: Edge[] }): Snapshot => ({
  id: state.workflowId,
  name: state.workflowName,
  nodes: state.nodes,
  edges: state.edges,
});

/** What gets stored, and the string two copies are compared by */
function toSaved(workflow: { name: string; nodes: TypedNode[]; edges: Edge[] }) {
  const content = { name: workflow.name, ...stripRunState(workflow) };
  return { content, serialized: JSON.stringify(content) };
}

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : 'browser storage is unavailable';

export function startWorkflowPersistence(
  db: WorkflowDb,
  store: typeof useWorkflowStore = useWorkflowStore,
): WorkflowPersistence {
  /** Ids with a record in the database, with the content last written or loaded */
  const known = new Map<string, string>();
  let dirty = false;
  let restored = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Database work runs one at a time, in the order it was asked for */
  let queue: Promise<void> = Promise.resolve();

  const log = (line: string) => store.getState().setLogs(logs => [...logs, line]);

  /** The workflow on the canvas could not be written: "Not saved", and one line, not one per change */
  const reportSaveFailure = (error: unknown) => {
    const message = messageOf(error);
    const alreadyReported = store.getState().saveError !== null;
    store.getState().setSaveError(message);
    if (!alreadyReported) log(`⚠️ Could not save this workflow in the browser: ${message}`);
  };

  const clearSaveFailure = () => {
    if (store.getState().saveError !== null) store.getState().setSaveError(null);
  };

  /** Anything else that failed. Says nothing about whether the open workflow is saved */
  let lastOtherFailure: string | null = null;
  const reportFailure = (what: string) => (error: unknown) => {
    const line = `⚠️ ${what}: ${messageOf(error)}`;
    // Not again for every time the menu is opened
    if (line !== lastOtherFailure) log(line);
    lastOtherFailure = line;
  };
  const reportReadFailure = reportFailure('Could not read the workflows saved in this browser');
  const reportChangeFailure = reportFailure('Could not change the workflows saved in this browser');

  /** Runs a database operation after the ones already queued. Never rejects */
  const enqueue = <T>(work: () => Promise<T>, fallback: T, onFailure: (error: unknown) => void): Promise<T> => {
    const result = queue.then(work).catch((error) => {
      onFailure(error);
      return fallback;
    });
    queue = result.then(() => undefined);
    return result;
  };

  const cancelTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const write = (snapshot: Snapshot) => {
    const id = snapshot.id;
    if (id === null) return;
    void enqueue(async () => {
      const { content, serialized } = toSaved(snapshot);
      const current = store.getState().workflowId === id;
      // Only run state changed (or nothing did), or an empty canvas, which is
      // not worth an entry until it has been one: nothing is unsaved
      if (known.get(id) === serialized || (content.nodes.length === 0 && !known.has(id))) {
        if (current) clearSaveFailure();
        return;
      }
      try {
        await db.put({ id, updatedAt: Date.now(), ...content });
      } catch (error) {
        // Still unsaved: the next change or flush tries again
        if (store.getState().workflowId === id) dirty = true;
        throw error;
      }
      known.set(id, serialized);
      clearSaveFailure();
    }, undefined, reportSaveFailure);
  };

  const saveNow = () => {
    cancelTimer();
    if (!dirty) return;
    dirty = false;
    write(snapshotOf(store.getState()));
  };

  const schedule = () => {
    cancelTimer();
    timer = setTimeout(() => {
      timer = null;
      // Not before restore has finished, and not in the middle of a run: both
      // schedule again when they are over
      if (!restored || store.getState().executionStatus !== 'idle') return;
      saveNow();
    }, AUTOSAVE_DELAY_MS);
  };

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.workflowId !== prev.workflowId) {
      // The canvas was swapped: what was pending belongs to the previous workflow
      cancelTimer();
      if (dirty && prev.workflowId !== null) write(snapshotOf(prev));
      dirty = true;
      schedule();
      return;
    }
    if (state.nodes !== prev.nodes || state.edges !== prev.edges || state.workflowName !== prev.workflowName) {
      dirty = true;
      schedule();
      return;
    }
    if (dirty && state.executionStatus === 'idle' && prev.executionStatus !== 'idle') schedule();
  });

  const restore = async () => {
    try {
      const lastOpenId = await db.getLastOpenId();
      const record = lastOpenId ? await db.get(lastOpenId) : null;
      if (stopped) return;
      const { nodes, workflowId } = store.getState();
      // A workflow loaded while this was reading stays
      if (record && nodes.length === 0 && workflowId === null) {
        known.set(record.id, toSaved(record).serialized);
        store.getState().replaceWorkflow({ nodes: record.nodes, edges: record.edges, name: record.name, id: record.id });
      }
    } catch (error) {
      // The record is left as it is; the canvas starts as a new workflow
      reportReadFailure(error);
    }
    if (stopped) return;
    if (store.getState().workflowId === null) store.getState().setWorkflowId(crypto.randomUUID());
    restored = true;
    if (dirty) schedule();
  };
  const ready = restore();

  const flush = async () => {
    await ready;
    if (!stopped) saveNow();
    await queue;
  };

  const startEmpty = () => store.getState().replaceWorkflow({ nodes: [], edges: [], name: 'Untitled' });

  return {
    ready,
    flush,

    async open(id) {
      await flush();
      const record = await enqueue(() => db.get(id), null, reportReadFailure);
      if (!record || stopped) return false;
      known.set(record.id, toSaved(record).serialized);
      store.getState().replaceWorkflow({ nodes: record.nodes, edges: record.edges, name: record.name, id: record.id });
      void enqueue(() => db.setLastOpenId(id), undefined, reportChangeFailure);
      return true;
    },

    async createNew() {
      await flush();
      startEmpty();
      // A reload shows this empty canvas, not the workflow that was open before
      await enqueue(() => db.setLastOpenId(null), undefined, reportChangeFailure);
    },

    async rename(id, name) {
      if (id === store.getState().workflowId) {
        store.getState().setWorkflowName(name);
        return;
      }
      await enqueue(() => db.rename(id, name), undefined, reportChangeFailure);
    },

    async remove(id) {
      if (id === store.getState().workflowId) {
        // Its pending changes must not write it back
        cancelTimer();
        dirty = false;
        startEmpty();
      }
      await enqueue(async () => {
        await db.delete(id);
        known.delete(id);
      }, undefined, reportChangeFailure);
    },

    list() {
      return enqueue(async () => {
        const workflows = await db.list();
        lastOtherFailure = null;
        return workflows as SavedWorkflowSummary[] | null;
      }, null, reportReadFailure);
    },

    stop() {
      stopped = true;
      cancelTimer();
      unsubscribe();
    },
  };
}
