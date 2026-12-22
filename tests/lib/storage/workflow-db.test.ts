import { describe, it, expect, vi, afterEach } from 'vitest';
import { IDBFactory, IDBObjectStore as FakeObjectStore } from 'fake-indexeddb';
import { openWorkflowDb, type SavedWorkflow } from '@/lib/storage/workflow-db';
import type { TypedNode } from '@/types';

const promptNode = (id: string): TypedNode =>
  ({ id, type: 'prompt', position: { x: 0, y: 0 }, data: { name: id, text: 'hello' } } as unknown as TypedNode);

const wf = (id: string, name: string, updatedAt: number, nodeCount = 1): SavedWorkflow => ({
  id,
  name,
  updatedAt,
  nodes: Array.from({ length: nodeCount }, (_, i) => promptNode(`${id}-${i}`)),
  edges: [],
});

const freshDb = () => openWorkflowDb(new IDBFactory());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('workflow db', () => {
  it('put then get returns the record', async () => {
    const db = freshDb();
    const record = wf('a', 'A', 1);
    await db.put(record);
    expect(await db.get('a')).toEqual(record);
    expect(await db.get('missing')).toBeNull();
  });

  it('list is newest first, with node counts', async () => {
    const db = freshDb();
    await db.put(wf('a', 'A', 1, 2));
    await db.put(wf('b', 'B', 3));
    await db.put(wf('c', 'C', 2));
    expect(await db.list()).toEqual([
      { id: 'b', name: 'B', updatedAt: 3, nodeCount: 1 },
      { id: 'c', name: 'C', updatedAt: 2, nodeCount: 1 },
      { id: 'a', name: 'A', updatedAt: 1, nodeCount: 2 },
    ]);
  });

  it('put marks the workflow as last open', async () => {
    const db = freshDb();
    expect(await db.getLastOpenId()).toBeNull();
    await db.put(wf('a', 'A', 1));
    await db.put(wf('b', 'B', 2));
    expect(await db.getLastOpenId()).toBe('b');
  });

  it('setLastOpenId sets and clears the last-open workflow', async () => {
    const db = freshDb();
    await db.setLastOpenId('a');
    expect(await db.getLastOpenId()).toBe('a');
    await db.setLastOpenId(null);
    expect(await db.getLastOpenId()).toBeNull();
  });

  it('rename changes the name and updatedAt, and nothing else', async () => {
    const db = freshDb();
    const record = wf('a', 'A', 1, 2);
    await db.put(record);
    await db.rename('a', 'Renamed');
    const renamed = await db.get('a');
    expect(renamed?.name).toBe('Renamed');
    expect(renamed?.updatedAt).toBeGreaterThan(1);
    expect(renamed?.nodes).toEqual(record.nodes);
    expect(renamed?.edges).toEqual(record.edges);

    const before = await db.list();
    await db.rename('missing', 'x');
    expect(await db.list()).toEqual(before);
  });

  it('delete removes the record and clears last-open when it pointed at it', async () => {
    const db = freshDb();
    await db.put(wf('a', 'A', 1));
    await db.put(wf('b', 'B', 2));
    await db.delete('b');
    expect(await db.get('b')).toBeNull();
    expect(await db.getLastOpenId()).toBeNull();

    await db.put(wf('a', 'A', 3));
    await db.put(wf('b', 'B', 4));
    await db.delete('a');
    expect(await db.getLastOpenId()).toBe('b');
  });

  it('keeps a large document whole', async () => {
    const db = freshDb();
    const content = 'x'.repeat(6 * 1024 * 1024);
    const doc = { id: 'doc', type: 'document', position: { x: 0, y: 0 }, data: { name: 'Doc', content } } as unknown as TypedNode;
    await db.put({ id: 'big', name: 'Big', updatedAt: 1, nodes: [doc], edges: [] });
    const saved = await db.get('big');
    expect((saved?.nodes[0].data as { content: string }).content.length).toBe(content.length);
  });

  it('a second connection sees and overwrites the same record', async () => {
    const factory = new IDBFactory();
    const first = openWorkflowDb(factory);
    const second = openWorkflowDb(factory);
    await first.put(wf('a', 'A', 1));
    const changed = wf('a', 'A from the other tab', 2, 3);
    await second.put(changed);
    expect(await first.get('a')).toEqual(changed);
  });

  it('rejects when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const db = openWorkflowDb();
    await expect(db.list()).rejects.toBeInstanceOf(Error);
  });

  it('list does not read the workflows themselves', async () => {
    const db = freshDb();
    await db.put(wf('a', 'A', 1, 2));
    await db.put(wf('b', 'B', 2));

    // A workflow can hold megabytes of document text; the list must not load it
    const reads = (['get', 'getAll', 'openCursor'] as const).map(method => vi.spyOn(FakeObjectStore.prototype, method));
    expect(await db.list()).toHaveLength(2);
    const storesRead = reads.flatMap(spy => spy.mock.contexts.map(store => (store as IDBObjectStore).name));
    expect(storesRead).not.toContain('workflows');
  });

  it('rename and delete keep the list in step', async () => {
    const db = freshDb();
    await db.put(wf('a', 'A', 1));
    await db.put(wf('b', 'B', 2));
    await db.rename('a', 'A2');
    await db.delete('b');
    const list = await db.list();
    expect(list.map(w => [w.id, w.name, w.nodeCount])).toEqual([['a', 'A2', 1]]);
    expect(list[0].updatedAt).toBe((await db.get('a'))?.updatedAt);
  });

  it('lists workflows saved by the first version of the database', async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const open = factory.open('agent-workflow-sandbox', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('workflows', { keyPath: 'id' });
        open.result.createObjectStore('meta');
      };
      open.onsuccess = () => {
        const tx = open.result.transaction(['workflows', 'meta'], 'readwrite');
        tx.objectStore('workflows').put(wf('old', 'Old', 5, 3));
        tx.objectStore('meta').put('old', 'lastOpenId');
        tx.oncomplete = () => { open.result.close(); resolve(); };
      };
      open.onerror = () => reject(open.error);
    });

    const db = openWorkflowDb(factory);
    expect(await db.list()).toEqual([{ id: 'old', name: 'Old', updatedAt: 5, nodeCount: 3 }]);
    expect(await db.getLastOpenId()).toBe('old');
    expect((await db.get('old'))?.nodes).toHaveLength(3);
  });

  it('a failed write rejects with the browser\'s own error', async () => {
    const db = freshDb();
    await db.put(wf('a', 'A', 1));
    // Make the next write fail inside the transaction, the way a full disk does
    vi.spyOn(FakeObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      return this.add(value, key);
    });
    await expect(db.put(wf('a', 'A', 2))).rejects.toMatchObject({ name: 'ConstraintError' });
  });

  it('reconnects after the browser closes the database', async () => {
    const factory = new IDBFactory();
    let connection: IDBDatabase | undefined;
    const open = factory.open.bind(factory);
    vi.spyOn(factory, 'open').mockImplementation((...args: Parameters<IDBFactory['open']>) => {
      const req = open(...args);
      req.addEventListener('success', () => { connection = req.result; });
      return req;
    });
    const db = openWorkflowDb(factory);
    await db.put(wf('a', 'A', 1));

    // What the browser does when site data is cleared or storage is evicted
    connection!.close();
    connection!.onclose?.(new Event('close'));
    expect((await db.get('a'))?.name).toBe('A');
  });
});
