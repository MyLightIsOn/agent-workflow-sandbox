/**
 * Where unsaved changes go while the page is being closed.
 *
 * An IndexedDB write is asynchronous and may not finish before the tab is
 * gone; localStorage is written synchronously. It holds about 5 MB, so a
 * workflow with large documents does not fit: then nothing is stashed and the
 * database write is all there is.
 */
import type { SavedWorkflow } from './workflow-db'
import type { WorkflowStash } from '@/lib/store/workflow-persistence'

export const STASH_KEY = 'workflowStash'

const storage = (): Storage | null =>
  (globalThis as { localStorage?: Storage }).localStorage ?? null

function isSavedWorkflow(value: unknown): value is SavedWorkflow {
  if (!value || typeof value !== 'object') return false
  const w = value as Record<string, unknown>
  return (
    typeof w.id === 'string' &&
    typeof w.name === 'string' &&
    typeof w.updatedAt === 'number' &&
    Array.isArray(w.nodes) &&
    Array.isArray(w.edges)
  )
}

/** Never throws: without localStorage, or with it full, it holds nothing. */
export function localStorageStash(): WorkflowStash {
  return {
    read() {
      try {
        const raw = storage()?.getItem(STASH_KEY)
        if (!raw) return null
        const parsed: unknown = JSON.parse(raw)
        return isSavedWorkflow(parsed) ? parsed : null
      } catch {
        return null
      }
    },

    write(workflow) {
      try {
        storage()?.setItem(STASH_KEY, JSON.stringify(workflow))
      } catch {
        // Too large. An older stash must not be taken for these changes
        this.clear()
      }
    },

    clear() {
      try {
        storage()?.removeItem(STASH_KEY)
      } catch {
        // Nothing to clear
      }
    },
  }
}
