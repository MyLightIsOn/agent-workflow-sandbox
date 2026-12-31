import type { Dispatch, SetStateAction } from 'react'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import type { RunStats } from '@/types'
import type { LaneOutput } from '@/types/compare-run'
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

/** How one provider's run ended */
export interface LaneRun {
  stats: RunStats
  /** Last output of each node that produced one, in the order of the workflow's nodes */
  outputs: LaneOutput[]
  /** The message, when the run itself failed or was given up on (a node that failed is in `stats`) */
  error?: string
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
 * Returns one `LaneRun` per provider, in order.
 *
 * With `laneGraphs`, lane `i` runs `laneGraphs[i]` in place of `nodes` and no model is overridden: every
 * agent keeps its own. Its stats are named by the lane's display name.
 */
export async function runCompare(
  providers: CompareProvider[],
  nodes: TypedNode[],
  edges: Edge[],
  setCompareLogs: Dispatch<SetStateAction<string[][]>>,
  executionControls: Array<{ current: ExecutionStatus }>,
  laneGraphs?: TypedNode[][],
): Promise<LaneRun[]> {
  if (executionControls.length < providers.length) {
    throw new Error(
      `runCompare: executionControls.length (${executionControls.length}) must be >= providers.length (${providers.length})`
    )
  }

  // providers may be empty — Promise.allSettled([]) resolves immediately with no runs
  const results = await Promise.allSettled(
    providers.map(async (provider, i): Promise<LaneRun> => {
      const engine = buildCompareEngine(i, setCompareLogs, executionControls[i]);
      // A node in a loop completes once per pass: the last output replaces the others
      const outputs = new Map<string, string>();
      engine.emitter.on('node:complete', (e) => { outputs.set(e.nodeId, e.output); });
      // The runner gave up (e.g. a runaway loop) without throwing
      let error: string | undefined;
      engine.emitter.on('execution:error', (e) => { error ??= e.message; });
      const graph = laneGraphs?.[i];
      const laneNodes = graph ?? nodes;
      const { stats } = await runParallel(
        laneNodes,
        edges,
        engine,
        graph ? undefined : { providerOverride: provider.model },
      );
      return {
        stats: graph ? { ...stats, provider: provider.displayName } : stats,
        outputs: laneNodes.filter(n => outputs.has(n.id)).map(n => ({
          nodeId: n.id,
          nodeName: (n.data as { name?: string }).name ?? n.type ?? n.id,
          nodeType: n.type ?? 'unknown',
          output: outputs.get(n.id)!,
        })),
        error,
      };
    })
  )

  return results.map((result, i) => {
    if (result.status === 'fulfilled') return result.value
    return {
      stats: {
        provider: laneGraphs?.[i] ? providers[i].displayName : providers[i].model,
        totalLatencyMs: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        totalCostUsd: 0,
        nodes: [],
      },
      outputs: [],
      error: result.reason instanceof Error ? result.reason.message : String(result.reason),
    }
  })
}
