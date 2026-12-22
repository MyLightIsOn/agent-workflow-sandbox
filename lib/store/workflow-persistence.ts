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
import type { SavedWorkflow, SavedWorkflowSummary, WorkflowDb } from '@/lib/storage/workflow-db';
import { useWorkflowStore } from './workflow-store';

export const AUTOSAVE_DELAY_MS = 500;

/**
 * A place that can be written synchronously while the page is being closed,
 * when a database write may not finish (`lib/storage/workflow-stash.ts`).
 */
export interface WorkflowStash {
  read(): SavedWorkflow | null;
  write(workflow: SavedWorkflow): void;
  clear(): void;
}

export interface WorkflowPersistence {
  /** Resolves when the last-open workflow has been restored (or there was none) */
  ready: Promise<void>;
  /** Writes pending changes now. Resolves when the write has finished; never rejects */
  flush(): Promise<void>;
  /**
   * For when the page is hidden or closed: flushes, and first puts unsaved
   * changes in the stash, in case the tab is gone before the write finishes.
   */
  hide(): Promise<void>;
  /**
   * Flushes, then puts a saved workflow on the canvas. 'unsaved': the workflow
   * on the canvas could not be saved, so nothing was switched (pass
   * `evenIfUnsaved` to switch anyway). 'missing': it no longer exists.
   */
  open(id: string, options?: { evenIfUnsaved?: boolean }): Promise<'opened' | 'missing' | 'unsaved'>;
  /** Flushes, then starts an empty workflow named "Untitled". False: not done, as 'unsaved' above */
  createNew(options?: { evenIfUnsaved?: boolean }): Promise<boolean>;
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

/** What gets stored, and a fingerprint two copies are compared by */
function toSaved(workflow: { name: string; nodes: TypedNode[]; edges: Edge[] }) {
  const content = { name: workflow.name, ...stripRunState(workflow) };
  return { content, fingerprint: fingerprintOf(JSON.stringify(content)) };
}

/**
 * A short hash (cyrb53) in place of the text itself, which can be megabytes of
 * document per workflow visited.
 */
function fingerprintOf(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${text.length}:${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}`;
}

/** What React Flow keeps on a node or edge that is not part of the workflow */
const VIEW_ONLY = new Set(['selected', 'dragging', 'measured']);

/** True when two versions of a node or edge differ, if at all, only in view state */
function sameItem(a: object, b: object): boolean {
  if (a === b) return true;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (VIEW_ONLY.has(key) || left[key] === right[key]) continue;
    if (key === 'position') {
      const from = left.position as { x?: number; y?: number } | undefined;
      const to = right.position as { x?: number; y?: number } | undefined;
      if (from && to && from.x === to.x && from.y === to.y) continue;
    }
    return false;
  }
  return true;
}

/** Selecting, measuring and the like: nothing to save, and not worth serialising to find out */
const sameItems = (a: readonly object[], b: readonly object[]): boolean =>
  a === b || (a.length === b.length && a.every((item, i) => sameItem(item, b[i])));

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : 'browser storage is unavailable';

export function startWorkflowPersistence(
  db: WorkflowDb,
  store: typeof useWorkflowStore = useWorkflowStore,
  options: { stash?: WorkflowStash } = {},
): WorkflowPersistence {
  const { stash } = options;
  /** Ids with a record in the database, with the fingerprint of what was last written or loaded */
  const known = new Map<string, string>();
  /** Workflows no longer on the canvas whose last write failed; tried again when a write works */
  const unwritten = new Map<string, Snapshot>();
  let dirty = false;
  let restored = false;
  let stopped = false;
  let writesInFlight = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Database work runs one at a time, in the order it was asked for */
  let queue: Promise<void> = Promise.resolve();

  const log = (line: string) => store.getState().setLogs(logs => [...logs, line]);

  /** A workflow could not be written: "Not saved", and one line, not one per change */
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

  /** Resolves when the queue is empty, including work queued while waiting */
  const queueEmpty = async () => {
    let seen: Promise<void>;
    do {
      seen = queue;
      await seen;
    } while (seen !== queue);
  };

  const cancelTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const retryUnwritten = () => {
    const again = [...unwritten.values()];
    unwritten.clear();
    again.forEach(write);
  };

  function write(snapshot: Snapshot) {
    const id = snapshot.id;
    if (id === null) return;
    writesInFlight++;
    void enqueue(async () => {
      try {
        const { content, fingerprint } = toSaved(snapshot);
        // Only run state changed (or nothing did), or an empty canvas, which is
        // not worth an entry until it has been one: nothing is unsaved
        if (known.get(id) === fingerprint || (content.nodes.length === 0 && !known.has(id))) {
          if (store.getState().workflowId === id && unwritten.size === 0) clearSaveFailure();
          return;
        }
        await db.put({ id, updatedAt: Date.now(), ...content });
        known.set(id, fingerprint);
        // Storage works again: the ones left behind get their turn, and the
        // marker goes when they are through
        if (unwritten.size > 0) retryUnwritten();
        else clearSaveFailure();
      } catch (error) {
        // Still unsaved. On the canvas: the next change or flush tries again.
        // Swapped away: kept here until a write works
        if (store.getState().workflowId === id) dirty = true;
        else unwritten.set(id, snapshot);
        throw error;
      } finally {
        writesInFlight--;
      }
    }, undefined, reportSaveFailure);
  }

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
    if (
      state.workflowName !== prev.workflowName ||
      !sameItems(state.nodes, prev.nodes) ||
      !sameItems(state.edges, prev.edges)
    ) {
      dirty = true;
      schedule();
      return;
    }
    if (dirty && state.executionStatus === 'idle' && prev.executionStatus !== 'idle') schedule();
  });

  /** Changes a closed tab left in the stash because their write had not finished */
  const recoverStash = async () => {
    const left = stash?.read();
    if (!left) return;
    const record = await db.get(left.id);
    if (!record || record.updatedAt < left.updatedAt) await db.put(left);
    stash?.clear();
  };

  const restore = async () => {
    try {
      await recoverStash();
      const lastOpenId = await db.getLastOpenId();
      const record = lastOpenId ? await db.get(lastOpenId) : null;
      if (stopped) return;
      const { nodes, workflowId } = store.getState();
      // A workflow loaded while this was reading stays
      if (record && nodes.length === 0 && workflowId === null) {
        known.set(record.id, toSaved(record).fingerprint);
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
    if (!stopped) {
      saveNow();
      retryUnwritten();
    }
    await queueEmpty();
  };

  /** After a flush: the workflow on the canvas has changes the database refused */
  const leavingWouldLoseChanges = () => dirty;

  const startEmpty = () => store.getState().replaceWorkflow({ nodes: [], edges: [], name: 'Untitled' });

  return {
    ready,
    flush,

    hide() {
      const state = store.getState();
      const id = state.workflowId;
      if (stash && restored && !stopped && id !== null && (dirty || writesInFlight > 0)) {
        const { content } = toSaved(snapshotOf(state));
        if (content.nodes.length > 0 || known.has(id)) {
          try {
            stash.write({ id, updatedAt: Date.now(), ...content });
          } catch {
            // Best effort: the flush below is still tried
          }
        }
      }
      return flush().then(() => {
        // Still here and everything written: the stash is not needed
        if (!dirty && writesInFlight === 0) {
          try {
            stash?.clear();
          } catch {
            // Nothing to do about it
          }
        }
      });
    },

    async open(id, { evenIfUnsaved = false } = {}) {
      await flush();
      if (leavingWouldLoseChanges() && !evenIfUnsaved) return 'unsaved';

      // Left behind unsaved earlier: its changes are newer than its record
      const left = unwritten.get(id);
      if (left) {
        unwritten.delete(id);
        store.getState().replaceWorkflow({ nodes: left.nodes, edges: left.edges, name: left.name, id });
        return 'opened';
      }

      const record = await enqueue(() => db.get(id), null, reportReadFailure);
      if (!record || stopped) return 'missing';
      known.set(record.id, toSaved(record).fingerprint);
      store.getState().replaceWorkflow({ nodes: record.nodes, edges: record.edges, name: record.name, id: record.id });
      void enqueue(() => db.setLastOpenId(id), undefined, reportChangeFailure);
      return 'opened';
    },

    async createNew({ evenIfUnsaved = false } = {}) {
      await flush();
      if (leavingWouldLoseChanges() && !evenIfUnsaved) return false;
      startEmpty();
      // A reload shows this empty canvas, not the workflow that was open before
      await enqueue(() => db.setLastOpenId(null), undefined, reportChangeFailure);
      return true;
    },

    async rename(id, name) {
      if (id === store.getState().workflowId) {
        store.getState().setWorkflowName(name);
        return;
      }
      await enqueue(() => db.rename(id, name), undefined, reportChangeFailure);
    },

    async remove(id) {
      unwritten.delete(id);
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
