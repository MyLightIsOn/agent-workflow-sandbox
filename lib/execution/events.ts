import type { ModelCall } from '@/types/model-call';

export type ReviewRequest = {
  reviewerLabel: string;
  nodeName: string;
  instructions?: string;
  content: string;
  mode: 'approve-reject' | 'edit-and-approve';
};

export type ExecutionEvent =
  | { type: 'node:start'; nodeId: string }
  | { type: 'node:complete'; nodeId: string; output: string }
  | { type: 'node:error'; nodeId: string; error: string }
  /** `id` names the line so a later `log:update` can replace it */
  | { type: 'log:append'; message: string; id?: string }
  /** Replaces the line appended with the same `id`. Unknown ids are ignored. */
  | { type: 'log:update'; id: string; message: string }
  | { type: 'node:data'; nodeId: string; patch: Record<string, unknown> }
  /** What a model was given, for every call (mock calls included) */
  | { type: 'model:call'; call: ModelCall }
  | { type: 'edge:style'; updates: Array<{ edgeId: string; style: object; animated: boolean }> }
  | { type: 'execution:start'; levelCount: number }
  | { type: 'execution:done' }
  | { type: 'execution:cancelled' }
  | { type: 'execution:paused' }
  | { type: 'execution:resumed' }
  | { type: 'execution:error'; message: string }
  | { type: 'review:request'; nodeId: string; request: ReviewRequest }
  | { type: 'error-recovery:request'; nodeId: string; nodeName: string; message: string };

export class ExecutionEventEmitter {
  private listeners = new Map<string, Set<(event: ExecutionEvent) => void>>();

  on<T extends ExecutionEvent['type']>(
    type: T,
    handler: (event: Extract<ExecutionEvent, { type: T }>) => void
  ): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(handler as (event: ExecutionEvent) => void);

    // Return unsubscribe function
    return () => {
      this.listeners.get(type)?.delete(handler as (event: ExecutionEvent) => void);
    };
  }

  emit(event: ExecutionEvent): void {
    const handlers = this.listeners.get(event.type);
    if (handlers) {
      handlers.forEach((handler) => handler(event));
    }
  }

  removeAllListeners(): void {
    this.listeners.clear();
  }
}

let logSequence = 0;

/**
 * A unique id for one console line. Nodes in the same wave run concurrently
 * (and loop bodies run repeatedly), so "the last line" is not a safe target
 * for updates — each line that will be updated gets its own id instead.
 */
export function createLogId(nodeId: string): string {
  logSequence += 1;
  return `${nodeId}:${logSequence}`;
}

/**
 * Applies log events to an array of lines, tracking where each id landed.
 * Shared by the store bridge and the compare-mode columns.
 */
export function createLogReducer() {
  const indexById = new Map<string, number>();
  return {
    append(logs: string[], message: string, id?: string): string[] {
      if (id) indexById.set(id, logs.length);
      return [...logs, message];
    },
    update(logs: string[], id: string, message: string): string[] {
      const index = indexById.get(id);
      if (index === undefined || index >= logs.length) return logs;
      const updated = [...logs];
      updated[index] = message;
      return updated;
    },
  };
}

let modelCallSequence = 0;

/** Reports what a model is about to be given (see `ModelCall`). */
export function recordModelCall(emitter: ExecutionEventEmitter, call: Omit<ModelCall, 'id'>): void {
  modelCallSequence += 1;
  emitter.emit({ type: 'model:call', call: { ...call, id: `${call.nodeId}:call:${modelCallSequence}` } });
}
