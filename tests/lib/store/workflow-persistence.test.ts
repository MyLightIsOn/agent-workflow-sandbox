import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import type { Edge } from '@xyflow/react';
import { useWorkflowStore, initialWorkflowState } from '@/lib/store/workflow-store';
import { openWorkflowDb, type SavedWorkflow, type WorkflowDb } from '@/lib/storage/workflow-db';
import {
  startWorkflowPersistence,
  AUTOSAVE_DELAY_MS,
  type WorkflowPersistence,
  type WorkflowStash,
} from '@/lib/store/workflow-persistence';
import type { TypedNode } from '@/types';

const getStore = () => useWorkflowStore.getState();

const node = (id: string, type: string, data: Record<string, unknown> = {}): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);

const prompt = (text = 'hello') => node('prompt', 'prompt', { text });

const saved = (id: string, name: string, updatedAt = 1): SavedWorkflow => ({
  id,
  name,
  updatedAt,
  nodes: [node(`${id}-prompt`, 'prompt', { text: `from ${id}` })],
  edges: [],
});

let db: WorkflowDb;
let p: WorkflowPersistence;

/** Stands in for the localStorage stash */
const memoryStash = (initial: SavedWorkflow | null = null) => {
  let held = initial;
  return {
    read: () => held,
    write: (workflow: SavedWorkflow) => { held = workflow; },
    clear: () => { held = null; },
  } satisfies WorkflowStash;
};

/** Lets the autosave delay pass and waits for the write it starts */
const settle = async () => {
  await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
  await p.flush();
};

/** Lets the delay pass and waits for the write, without the retry a flush would make */
const autosaveOnce = async () => {
  await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
  await p.list();
};

const start = async () => {
  p = startWorkflowPersistence(db);
  await p.ready;
};

const savedText = async (id: string) =>
  ((await db.get(id))?.nodes[0].data as { text?: string } | undefined)?.text;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  useWorkflowStore.setState({ ...initialWorkflowState, workflowId: null, saveError: null });
  db = openWorkflowDb(new IDBFactory());
});

afterEach(() => {
  p?.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('autosave', () => {
  it('saves the workflow after the delay', async () => {
    await start();
    getStore().setNodes([prompt()]);
    getStore().setWorkflowName('Mine');
    expect(await db.list()).toEqual([]);

    await settle();
    const record = await db.get(getStore().workflowId!);
    expect(record?.name).toBe('Mine');
    expect(record?.nodes).toHaveLength(1);
  });

  it('does not save an empty, never-saved workflow', async () => {
    await start();
    getStore().setWorkflowName('Empty');
    await settle();
    expect(await db.list()).toEqual([]);
  });

  it('saves without run state', async () => {
    await start();
    getStore().setNodes([node('a', 'prompt', { executionState: 'completed' }), node('b', 'result')]);
    getStore().setEdges([{ id: 'a-b', source: 'a', target: 'b', animated: true } as Edge]);
    await settle();

    const record = await db.get(getStore().workflowId!);
    expect(record?.nodes[0].data).not.toHaveProperty('executionState');
    expect(record?.edges[0]).not.toHaveProperty('animated');
  });

  it('does not write when only run state changed', async () => {
    await start();
    getStore().setNodes([prompt()]);
    await settle();

    const put = vi.spyOn(db, 'put');
    getStore().setNodes(nodes => nodes.map(n => ({ ...n, data: { ...n.data, executionState: 'completed' } }) as TypedNode));
    await settle();
    expect(put).not.toHaveBeenCalled();
  });

  it('does not write the output a run leaves on a chunker', async () => {
    await start();
    getStore().setNodes([node('c', 'chunker', { strategy: 'fixed', chunkSize: 500, overlap: 50 })]);
    await settle();

    const put = vi.spyOn(db, 'put');
    getStore().updateNodeData('c', { chunks: ['one', 'two'] });
    await settle();
    expect(put).not.toHaveBeenCalled();
  });

  it('waits for a run to finish', async () => {
    await start();
    getStore().setNodes([prompt('before')]);
    await settle();
    const id = getStore().workflowId!;

    getStore().setExecutionStatus('running');
    getStore().setNodes([prompt('edited during the run')]);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 2);
    expect(await savedText(id)).toBe('before');

    getStore().setExecutionStatus('idle');
    await settle();
    expect(await savedText(id)).toBe('edited during the run');
  });

  it('flush saves at once, even during a run', async () => {
    await start();
    getStore().setExecutionStatus('running');
    getStore().setNodes([prompt('closing the tab')]);
    await p.flush();
    expect(await savedText(getStore().workflowId!)).toBe('closing the tab');
  });

  it('clear keeps the same saved workflow', async () => {
    await start();
    getStore().setNodes([prompt()]);
    await settle();

    getStore().replaceWorkflow({ nodes: [], edges: [], id: getStore().workflowId! });
    await settle();
    const list = await db.list();
    expect(list).toHaveLength(1);
    expect(list[0].nodeCount).toBe(0);
  });

  it('stop ends autosave', async () => {
    await start();
    p.stop();
    getStore().setNodes([prompt()]);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 2);
    expect(await db.list()).toEqual([]);
  });
});

describe('restore', () => {
  it('restores the last-open workflow', async () => {
    await db.put(saved('a', 'Saved A'));
    await start();
    expect(getStore().workflowId).toBe('a');
    expect(getStore().workflowName).toBe('Saved A');
    expect(getStore().nodes.map(n => n.id)).toEqual(['a-prompt']);
  });

  it('starts empty with a fresh id when nothing is saved', async () => {
    await start();
    expect(getStore().nodes).toEqual([]);
    expect(getStore().workflowId).toEqual(expect.any(String));
  });

  it('restoring a workflow does not write it again', async () => {
    await db.put(saved('a', 'Saved A'));
    const put = vi.spyOn(db, 'put');
    await start();
    await settle();
    expect(put).not.toHaveBeenCalled();
    expect((await db.get('a'))?.nodes).toHaveLength(1);
  });

  it('does not write before restore has finished', async () => {
    await db.put(saved('a', 'Saved A'));
    // Restore is still reading when the user drops a node
    let release: () => void = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    const getLastOpenId = db.getLastOpenId.bind(db);
    vi.spyOn(db, 'getLastOpenId').mockImplementation(async () => { await held; return getLastOpenId(); });
    const put = vi.spyOn(db, 'put');

    p = startWorkflowPersistence(db);
    getStore().setNodes([prompt('dropped early')]);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 2);
    expect(put).not.toHaveBeenCalled();

    release();
    await p.ready;
    // The node the user dropped stays, as a workflow of its own; the saved one is untouched
    expect(getStore().nodes.map(n => n.id)).toEqual(['prompt']);
    await settle();
    expect(getStore().workflowId).not.toBe('a');
    expect(await savedText(getStore().workflowId!)).toBe('dropped early');
    expect((await db.get('a'))?.nodes.map(n => n.id)).toEqual(['a-prompt']);
  });

  it('restore does not replace a workflow loaded meanwhile', async () => {
    await db.put(saved('a', 'Saved A'));
    p = startWorkflowPersistence(db);
    getStore().replaceWorkflow({ nodes: [node('t', 'prompt')], edges: [], name: 'Template' });
    await p.ready;

    expect(getStore().workflowName).toBe('Template');
    expect(getStore().workflowId).not.toBe('a');
    // ...and the workflow loaded meanwhile is saved like any other
    await settle();
    expect((await db.get(getStore().workflowId!))?.name).toBe('Template');
    expect((await db.get('a'))?.name).toBe('Saved A');
  });

  it('reports a workflow that cannot be read and leaves the canvas alone', async () => {
    await db.put(saved('a', 'Saved A'));
    vi.spyOn(db, 'get').mockRejectedValueOnce(new Error('corrupt'));
    await start();

    // Nothing failed to save, so no "Not saved"; the console says what happened
    expect(getStore().saveError).toBeNull();
    expect(getStore().logs.filter(l => l.includes('Could not read the workflows saved in this browser: corrupt'))).toHaveLength(1);
    expect(getStore().logs.some(l => l.includes('Could not save'))).toBe(false);
    expect(getStore().nodes).toEqual([]);
    expect(getStore().workflowId).not.toBe('a');
    await settle();
    expect((await db.get('a'))?.nodes).toHaveLength(1);
  });
});

describe('swapping the canvas', () => {
  it('saves pending changes to the old workflow when the canvas is swapped', async () => {
    await start();
    getStore().setNodes([prompt()]);
    const oldId = getStore().workflowId!;

    getStore().replaceWorkflow({ nodes: [node('t', 'prompt')], edges: [], name: 'Template' });
    const newId = getStore().workflowId!;
    await p.flush();
    expect((await db.get(oldId))?.nodes.map(n => n.id)).toEqual(['prompt']);

    await settle();
    expect((await db.get(newId))?.name).toBe('Template');
    expect(await db.list()).toHaveLength(2);
  });

  it('open puts a saved workflow on the canvas', async () => {
    await db.put(saved('a', 'Saved A', 1));
    await db.put(saved('b', 'Saved B', 2));
    await start();
    expect(getStore().workflowId).toBe('b');

    expect(await p.open('a')).toBe('opened');
    expect(getStore().workflowId).toBe('a');
    expect(getStore().nodes.map(n => n.id)).toEqual(['a-prompt']);
    await p.flush();
    expect(await db.getLastOpenId()).toBe('a');

    expect(await p.open('gone')).toBe('missing');
    expect(getStore().workflowId).toBe('a');
  });

  it('opening a workflow does not count as a change to it', async () => {
    await db.put(saved('a', 'Saved A', 1));
    await db.put(saved('b', 'Saved B', 2));
    await start();
    await p.open('a');
    await settle();
    expect((await db.list()).map(w => w.id)).toEqual(['b', 'a']);
  });

  it('createNew starts an empty Untitled workflow and keeps the old one', async () => {
    await start();
    getStore().setNodes([prompt()]);
    getStore().setWorkflowName('Mine');
    const oldId = getStore().workflowId!;

    await p.createNew();
    expect(getStore().nodes).toEqual([]);
    expect(getStore().workflowName).toBe('Untitled');
    expect(getStore().workflowId).not.toBe(oldId);
    await settle();
    expect((await db.list()).map(w => w.id)).toEqual([oldId]);
    expect(await db.getLastOpenId()).toBeNull();
  });

  it('rename of the open workflow goes through the store', async () => {
    await db.put(saved('b', 'Saved B'));
    await db.setLastOpenId(null);
    await start();
    getStore().setNodes([prompt()]);
    await settle();
    const id = getStore().workflowId!;

    await p.rename(id, 'New name');
    expect(getStore().workflowName).toBe('New name');
    await settle();
    expect((await db.get(id))?.name).toBe('New name');

    await p.rename('b', 'B2');
    expect((await db.get('b'))?.name).toBe('B2');
    expect(getStore().workflowName).toBe('New name');
  });

  it('removing the open workflow does not bring it back', async () => {
    await start();
    getStore().setNodes([prompt('first')]);
    await settle();
    const id = getStore().workflowId!;
    getStore().setNodes([prompt('unsaved edit')]);

    await p.remove(id);
    await settle();
    expect(await db.get(id)).toBeNull();
    expect(await db.list()).toEqual([]);
    expect(getStore().nodes).toEqual([]);
    expect(getStore().workflowId).not.toBe(id);
  });

  it('removing the open workflow during a run does not bring it back', async () => {
    await start();
    getStore().setNodes([prompt('first')]);
    await settle();
    const id = getStore().workflowId!;
    getStore().setExecutionStatus('running');
    getStore().setNodes([prompt('edited during the run')]);

    await p.remove(id);
    await settle();
    expect(await db.get(id)).toBeNull();
    expect(await db.list()).toEqual([]);
  });

  it('removing another workflow leaves the canvas alone', async () => {
    await db.put(saved('a', 'Saved A', 1));
    await db.put(saved('b', 'Saved B', 2));
    await start();
    await p.remove('a');
    expect((await p.list())?.map(w => w.id)).toEqual(['b']);
    expect(getStore().workflowId).toBe('b');
  });
});

describe('when saving fails', () => {
  it('reports a failed save once and recovers', async () => {
    await start();
    vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('quota'));
    getStore().setNodes([prompt('one')]);
    await autosaveOnce();

    const failures = () => getStore().logs.filter(l => l.includes('Could not save this workflow in the browser: quota'));
    expect(getStore().saveError).toBe('quota');
    expect(failures()).toHaveLength(1);

    getStore().setNodes([prompt('two')]);
    await settle();
    expect(getStore().saveError).toBeNull();
    expect(await savedText(getStore().workflowId!)).toBe('two');
    expect(failures()).toHaveLength(1);
  });

  it('keeps the unsaved change for the next flush', async () => {
    await start();
    vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('quota'));
    getStore().setNodes([prompt('one')]);
    await autosaveOnce();

    expect(await db.list()).toEqual([]);
    await p.flush();
    expect(await savedText(getStore().workflowId!)).toBe('one');
  });

  it('drops the marker when there is nothing left to save', async () => {
    await start();
    vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('quota'));
    getStore().setNodes([prompt('one')]);
    await autosaveOnce();
    expect(getStore().saveError).toBe('quota');

    // Never saved and now empty again: nothing is unsaved any more
    getStore().setNodes([]);
    await settle();
    expect(getStore().saveError).toBeNull();
  });

  it('says so when the list cannot be read, without marking the workflow unsaved', async () => {
    await start();
    getStore().setNodes([prompt()]);
    await settle();
    vi.spyOn(db, 'list').mockRejectedValue(new Error('blocked'));

    expect(await p.list()).toBeNull();
    expect(await p.list()).toBeNull();
    expect(getStore().saveError).toBeNull();
    expect(getStore().logs.filter(l => l.includes('Could not read the workflows saved in this browser: blocked'))).toHaveLength(1);
  });

  it('keeps the editor working when the browser has no storage at all', async () => {
    vi.stubGlobal('indexedDB', undefined);
    db = openWorkflowDb();
    await start();
    expect(getStore().workflowId).toEqual(expect.any(String));

    getStore().setNodes([prompt('one')]);
    await settle();
    getStore().setNodes([prompt('two')]);
    await settle();
    expect(getStore().nodes).toHaveLength(1);
    expect(getStore().saveError).toEqual(expect.any(String));
    expect(getStore().logs.filter(l => l.includes('Could not save this workflow in the browser'))).toHaveLength(1);
    expect(await p.list()).toBeNull();
    vi.unstubAllGlobals();
  });

  it('does not switch away from a workflow that could not be saved', async () => {
    await db.put(saved('b', 'Saved B'));
    await db.setLastOpenId(null);
    await start();
    vi.spyOn(db, 'put').mockRejectedValue(new Error('quota'));
    getStore().setNodes([prompt('unsaved')]);
    const id = getStore().workflowId;

    expect(await p.open('b')).toBe('unsaved');
    expect(await p.createNew()).toBe(false);
    expect(getStore().workflowId).toBe(id);
    expect(getStore().nodes).toHaveLength(1);
    expect(getStore().saveError).toBe('quota');

    // ...unless the user says so
    expect(await p.open('b', { evenIfUnsaved: true })).toBe('opened');
    expect(getStore().workflowId).toBe('b');
  });

  it('retries a workflow that could not be saved before the canvas was swapped', async () => {
    await start();
    getStore().setNodes([prompt('left behind')]);
    const oldId = getStore().workflowId!;
    vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('quota'));

    getStore().replaceWorkflow({ nodes: [node('t', 'prompt')], edges: [], name: 'Template' });
    await settle();
    await settle();
    expect(await savedText(oldId)).toBe('left behind');
    expect((await db.get(getStore().workflowId!))?.name).toBe('Template');
    expect(getStore().saveError).toBeNull();
  });

  it('opening a workflow whose save failed brings its unsaved changes back', async () => {
    await db.put(saved('b', 'Saved B'));
    await start();
    const put = vi.spyOn(db, 'put').mockRejectedValue(new Error('quota'));
    getStore().setNodes([node('b-prompt', 'prompt', { text: 'edited' })]);
    getStore().replaceWorkflow({ nodes: [node('t', 'prompt')], edges: [], name: 'Template' });
    await p.flush();
    expect(await savedText('b')).toBe('from b');

    expect(await p.open('b', { evenIfUnsaved: true })).toBe('opened');
    expect((getStore().nodes[0].data as { text: string }).text).toBe('edited');

    put.mockRestore();
    await settle();
    expect(await savedText('b')).toBe('edited');
  });

  it('removing a workflow whose save failed does not save it later', async () => {
    await db.put(saved('b', 'Saved B'));
    await start();
    vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('quota'));
    getStore().setNodes([node('b-prompt', 'prompt', { text: 'edited' })]);
    getStore().replaceWorkflow({ nodes: [node('t', 'prompt')], edges: [], name: 'Template' });
    await p.flush();

    await p.remove('b');
    await settle();
    await settle();
    expect(await db.get('b')).toBeNull();
  });
});

describe('work that costs nothing to skip', () => {
  it('selecting a node does not serialise the workflow', async () => {
    await start();
    getStore().setNodes([prompt()]);
    getStore().setEdges([{ id: 'e', source: 'prompt', target: 'x' } as Edge]);
    await settle();

    const stringify = vi.spyOn(JSON, 'stringify');
    getStore().setNodes(nodes => nodes.map(n => ({ ...n, selected: true, measured: { width: 80, height: 40 } }) as TypedNode));
    getStore().setEdges(edges => edges.map(e => ({ ...e, selected: true })));
    await settle();
    expect(stringify).not.toHaveBeenCalled();
  });

  it('moving a node is still saved', async () => {
    await start();
    getStore().setNodes([prompt()]);
    await settle();
    getStore().setNodes(nodes => nodes.map(n => ({ ...n, position: { x: 40, y: 0 } })));
    await settle();
    expect((await db.get(getStore().workflowId!))?.nodes[0].position).toEqual({ x: 40, y: 0 });
  });
});

describe('closing the tab', () => {
  const startWithStash = async (stash: WorkflowStash) => {
    p = startWorkflowPersistence(db, useWorkflowStore, { stash });
    await p.ready;
  };

  it('hiding the page puts unsaved changes where a closed tab cannot lose them', async () => {
    const stash = memoryStash();
    await startWithStash(stash);
    getStore().setNodes([prompt('typed a moment ago')]);

    const hidden = p.hide();
    // Synchronously, before any database write can have finished
    expect((stash.read()?.nodes[0].data as { text: string }).text).toBe('typed a moment ago');
    expect(stash.read()?.id).toBe(getStore().workflowId);

    // The tab stayed open: the write went through and the stash is not needed
    await hidden;
    expect(await savedText(getStore().workflowId!)).toBe('typed a moment ago');
    expect(stash.read()).toBeNull();
  });

  it('stashes nothing when everything is saved', async () => {
    const stash = memoryStash();
    await startWithStash(stash);
    getStore().setNodes([prompt()]);
    await settle();

    void p.hide();
    expect(stash.read()).toBeNull();
  });

  it('keeps the stash when the write did not go through', async () => {
    const stash = memoryStash();
    await startWithStash(stash);
    vi.spyOn(db, 'put').mockRejectedValue(new Error('quota'));
    getStore().setNodes([prompt('unsaved')]);
    await p.hide();
    expect(stash.read()).not.toBeNull();
  });

  it('recovers changes that were not written before the tab closed', async () => {
    await db.put(saved('a', 'Saved A', 1));
    const late = { ...saved('a', 'Saved A', 10), nodes: [node('a-prompt', 'prompt', { text: 'late edit' })] };
    const stash = memoryStash(late);
    await startWithStash(stash);

    expect(getStore().workflowId).toBe('a');
    expect((getStore().nodes[0].data as { text: string }).text).toBe('late edit');
    expect(await savedText('a')).toBe('late edit');
    expect(stash.read()).toBeNull();
  });

  it('recovers a workflow that had never been written', async () => {
    const stash = memoryStash(saved('new', 'Brand new', 10));
    await startWithStash(stash);
    expect(getStore().workflowId).toBe('new');
    expect((await db.get('new'))?.name).toBe('Brand new');
  });

  it('ignores a stash older than the saved workflow', async () => {
    await db.put(saved('a', 'Saved A', 5));
    const stale = { ...saved('a', 'Stale', 1), nodes: [node('a-prompt', 'prompt', { text: 'stale' })] };
    const stash = memoryStash(stale);
    await startWithStash(stash);

    expect(getStore().workflowName).toBe('Saved A');
    expect(await savedText('a')).toBe('from a');
    expect(stash.read()).toBeNull();
  });
});
