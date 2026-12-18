import type { Dispatch, SetStateAction } from 'react'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import type { RunStats } from '@/types'
import type { ExecutionStatus, ExecutionEngine } from '@/lib/execution/parallel-runner'
import { runParallel } from '@/lib/execution/parallel-runner'
import { ExecutionEventEmitter, createLogReducer } from './events'

export interface CompareProvider {
  /** "provider/model-id" e.g. "anthropic/claude-sonnet-4-6" */
  model: string
  /** Display label e.g. "Claude Sonnet 4.6" */
  displayName: string
  /** When true, this provider is locked (Shadow Test — must be Ollama) */
  isLocked: boolean
}

/**
 * Build an ExecutionEngine for a single provider slot in compare mode.
 * Wires log:append / log:update events to the shared compareLogs state updater.
 */
function buildCompareEngine(
  index: number,
  setCompareLogs: Dispatch<SetStateAction<string[][]>>,
  executionControl: { current: ExecutionStatus },
): ExecutionEngine {
  const emitter = new ExecutionEventEmitter();

  const logReducer = createLogReducer();
  const updateColumn = (apply: (logs: string[]) => string[]) => {
    // A cancelled run may still be finishing a node; its output is no longer wanted
    if (executionControl.current === 'cancelled') return;
    setCompareLogs(prev => prev.map((logs, i) => (i === index ? apply(logs ?? []) : logs)));
  };

  emitter.on('log:append', (e) => {
    updateColumn(logs => logReducer.append(logs, e.message, e.id));
  });

  emitter.on('log:update', (e) => {
    updateColumn(logs => logReducer.update(logs, e.id, e.message));
  });

  return {
    emitter,
    control: executionControl,
    errorRecovery: { current: null },
    // Nobody is watching N columns at once: skip failed nodes instead of
    // waiting on a dialog, and auto-approve Human Review nodes.
    errorPolicy: 'skip',
  };
}

/**
 * Runs the same workflow against N providers in parallel.
 * Each provider gets its own log array and emitter. Node visual states are
 * suppressed (no node/edge state listeners registered on the emitter).
 */
export async function runCompare(
  providers: CompareProvider[],
  nodes: TypedNode[],
  edges: Edge[],
  setCompareLogs: Dispatch<SetStateAction<string[][]>>,
  executionControls: Array<{ current: ExecutionStatus }>,
): Promise<RunStats[]> {
  if (executionControls.length < providers.length) {
    throw new Error(
      `runCompare: executionControls.length (${executionControls.length}) must be >= providers.length (${providers.length})`
    )
  }

  // providers may be empty — Promise.allSettled([]) resolves immediately with no runs
  const results = await Promise.allSettled(
    providers.map((provider, i) => {
      const engine = buildCompareEngine(i, setCompareLogs, executionControls[i]);
      return runParallel(
        nodes,
        edges,
        engine,
        { providerOverride: provider.model },
      );
    })
  )

  return results.map((result, i) => {
    if (result.status === 'fulfilled') return result.value.stats
    return {
      provider: providers[i].model,
      totalLatencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      totalCostUsd: 0,
      nodes: [],
    } satisfies RunStats
  })
}
