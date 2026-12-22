/**
 * Saved workflows, kept in the browser's IndexedDB.
 *
 * IndexedDB rather than localStorage because a Document node carries the text
 * of its file (up to 10 MB), which does not fit in localStorage.
 */
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'

export interface SavedWorkflow {
  id: string
  name: string
  /** Milliseconds since the epoch */
  updatedAt: number
  /** Without run state (see `stripRunState`) */
  nodes: TypedNode[]
  edges: Edge[]
}

export interface SavedWorkflowSummary {
  id: string
  name: string
  updatedAt: number
  nodeCount: number
}

export interface WorkflowDb {
  /** Newest first */
  list(): Promise<SavedWorkflowSummary[]>
  get(id: string): Promise<SavedWorkflow | null>
  /** Writes the record and marks it as the last-open workflow, in one transaction */
  put(workflow: SavedWorkflow): Promise<void>
  /** Bumps `updatedAt`. Does nothing if the workflow is gone */
  rename(id: string, name: string): Promise<void>
  /** Deletes the record; clears last-open if it pointed at it */
  delete(id: string): Promise<void>
  getLastOpenId(): Promise<string | null>
  setLastOpenId(id: string | null): Promise<void>
}

const DB_NAME = 'agent-workflow-sandbox'
// 1: workflows, meta. 2: summaries, so the list does not load whole workflows
const DB_VERSION = 2
const WORKFLOWS = 'workflows'
/** One small row per workflow: what the list shows */
const SUMMARIES = 'summaries'
const META = 'meta'
const LAST_OPEN_KEY = 'lastOpenId'

const summaryOf = ({ id, name, updatedAt, nodes }: SavedWorkflow): SavedWorkflowSummary => ({
  id,
  name,
  updatedAt,
  nodeCount: nodes.length,
})

const asError = (error: unknown, fallback: string): Error =>
  error instanceof Error ? error : new Error(fallback)

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(asError(req.error, 'IndexedDB request failed'))
  })
}

/** Resolves once the transaction's writes are committed */
function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    // A failed request aborts the transaction, and only then does it carry the
    // error (a full disk: QuotaExceededError)
    tx.onabort = () => reject(asError(tx.error, 'The browser did not store the change'))
  })
}

/**
 * Opens (and creates on first use) the database. Nothing is opened until the
 * first method call; every method rejects when IndexedDB is unavailable.
 */
export function openWorkflowDb(factory?: IDBFactory): WorkflowDb {
  let connection: Promise<IDBDatabase> | null = null

  const connect = (): Promise<IDBDatabase> => {
    if (connection) return connection
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const idb = factory ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB
      if (!idb) {
        reject(new Error('This browser does not allow storage (IndexedDB is unavailable)'))
        return
      }
      const open = idb.open(DB_NAME, DB_VERSION)
      open.onupgradeneeded = () => {
        const db = open.result
        if (!db.objectStoreNames.contains(WORKFLOWS)) db.createObjectStore(WORKFLOWS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META)
        if (!db.objectStoreNames.contains(SUMMARIES)) {
          const summaries = db.createObjectStore(SUMMARIES, { keyPath: 'id' })
          // Workflows saved before there were summaries
          const cursor = open.transaction!.objectStore(WORKFLOWS).openCursor()
          cursor.onsuccess = () => {
            const at = cursor.result
            if (!at) return
            summaries.put(summaryOf(at.value as SavedWorkflow))
            at.continue()
          }
        }
      }
      open.onsuccess = () => {
        const db = open.result
        // Another tab upgrading the schema must not be blocked by this one
        db.onversionchange = () => {
          db.close()
          connection = null
        }
        // Closed by the browser (site data cleared, storage evicted): open again on the next call
        db.onclose = () => {
          connection = null
        }
        resolve(db)
      }
      open.onerror = () => reject(asError(open.error, 'Could not open browser storage'))
      open.onblocked = () => reject(new Error('Browser storage is blocked by another tab'))
    })
    connection = opening
    // A failed open is retried on the next call
    opening.catch(() => {
      if (connection === opening) connection = null
    })
    return opening
  }

  return {
    async list() {
      const db = await connect()
      const all = await request<SavedWorkflowSummary[]>(db.transaction(SUMMARIES).objectStore(SUMMARIES).getAll())
      return all.sort((a, b) => b.updatedAt - a.updatedAt)
    },

    async get(id) {
      const db = await connect()
      const record = await request<SavedWorkflow | undefined>(db.transaction(WORKFLOWS).objectStore(WORKFLOWS).get(id))
      return record ?? null
    },

    async put(workflow) {
      const db = await connect()
      const tx = db.transaction([WORKFLOWS, SUMMARIES, META], 'readwrite')
      const done = committed(tx)
      tx.objectStore(WORKFLOWS).put(workflow)
      tx.objectStore(SUMMARIES).put(summaryOf(workflow))
      tx.objectStore(META).put(workflow.id, LAST_OPEN_KEY)
      await done
    },

    async rename(id, name) {
      const db = await connect()
      const tx = db.transaction([WORKFLOWS, SUMMARIES], 'readwrite')
      const done = committed(tx)
      const store = tx.objectStore(WORKFLOWS)
      const get = store.get(id)
      get.onsuccess = () => {
        const record = get.result as SavedWorkflow | undefined
        if (!record) return
        const renamed = { ...record, name, updatedAt: Date.now() }
        store.put(renamed)
        tx.objectStore(SUMMARIES).put(summaryOf(renamed))
      }
      await done
    },

    async delete(id) {
      const db = await connect()
      const tx = db.transaction([WORKFLOWS, SUMMARIES, META], 'readwrite')
      const done = committed(tx)
      tx.objectStore(WORKFLOWS).delete(id)
      tx.objectStore(SUMMARIES).delete(id)
      const meta = tx.objectStore(META)
      const lastOpen = meta.get(LAST_OPEN_KEY)
      lastOpen.onsuccess = () => {
        if (lastOpen.result === id) meta.delete(LAST_OPEN_KEY)
      }
      await done
    },

    async getLastOpenId() {
      const db = await connect()
      const id = await request<unknown>(db.transaction(META).objectStore(META).get(LAST_OPEN_KEY))
      return typeof id === 'string' ? id : null
    },

    async setLastOpenId(id) {
      const db = await connect()
      const tx = db.transaction(META, 'readwrite')
      const done = committed(tx)
      if (id === null) tx.objectStore(META).delete(LAST_OPEN_KEY)
      else tx.objectStore(META).put(id, LAST_OPEN_KEY)
      await done
    },
  }
}
