import { getMockPacing, mockPause, pacedAsPlainNode, type MockPacing } from './mock-pacing';
import { topoSort } from "@/lib/topoSort";
import type { Edge } from "@xyflow/react";
import type { TypedNode, Id } from "@/types";
import type { NodeStats, RunStats, Score } from '@/types'
import { groupNodesByLevel } from "./levels";
import { MemoryManager } from "./memory-manager";
import { AuditLog } from "./audit-log";
import '@/lib/execution/executors/index'; // register all executors
import { getNodeExecutor } from './node-executor';
import type { ExecutionStatus, ReviewDecisionResult, RunOptions } from './node-executor';
import { ExecutionEventEmitter } from './events';

/**
 * Runner-local record of branching decisions. Node data in `nodesById` is a
 * snapshot taken at run start, so decisions made during the run live here.
 */
interface BranchDecisions {
  /** Router node id -> selected route id (matches the edge's sourceHandle) */
  routerDecisions: Record<Id, string>;
  /** Loop node id -> whether the loop has exited. Undefined until first evaluated. */
  loopExited: Record<Id, boolean>;
  /**
   * Loops whose "continue" branch never leads back to the loop. Their body runs
   * once as ordinary downstream nodes instead of being re-entered.
   */
  openLoops: Set<Id>;
}

/**
 * Whether a branching node's decision selects this edge.
 * - 'selected': the edge is on the chosen branch (or the source does not branch)
 * - 'rejected': the source chose a different branch
 * - 'undecided': the source has not made its decision yet (or, for a loop's
 *   exit edge, has not exited yet)
 */
type EdgeSelection = 'selected' | 'rejected' | 'undecided';

function getEdgeSelection(
  edge: Edge,
  nodesById: Record<Id, TypedNode>,
  decisions: BranchDecisions,
): EdgeSelection {
  const sourceNode = nodesById[edge.source as Id];

  // Edges without a sourceHandle are not tied to a branch (backward compatibility)
  if (!sourceNode || !edge.sourceHandle) return 'selected';

  if (sourceNode.type === 'router') {
    const route = decisions.routerDecisions[edge.source as Id];
    if (route === undefined) return 'undecided';
    return edge.sourceHandle === route ? 'selected' : 'rejected';
  }

  if (sourceNode.type === 'loop') {
    const exited = decisions.loopExited[edge.source as Id];
    if (exited === undefined) return 'undecided';
    if (edge.sourceHandle === 'exit') return exited ? 'selected' : 'undecided';
    if (edge.sourceHandle === 'continue') {
      return exited && !decisions.openLoops.has(edge.source as Id) ? 'rejected' : 'selected';
    }
  }

  return 'selected';
}

export type { ExecutionStatus, RunOptions };

/**
 * Execution engine: decoupled control objects and event emitter.
 * Callers (UI, store, tests) provide this instead of 11 React setter parameters.
 */
export interface ExecutionEngine {
  emitter: ExecutionEventEmitter;
  control: { current: ExecutionStatus };
  errorRecovery: { current: 'retry' | 'skip' | 'abort' | null };
  /**
   * Where Human Review nodes read the reviewer's decision from. Omit for
   * non-interactive runs (e.g. compare mode): reviews are then auto-approved.
   */
  reviewDecision?: { current: ReviewDecisionResult | null };
  /**
   * What to do when a node fails.
   * - 'ask' (default): emit `error-recovery:request` and wait on `errorRecovery`
   * - 'skip': log the error and carry on without the node (non-interactive runs)
   */
  errorPolicy?: 'ask' | 'skip';
  /**
   * Called once, before any node runs, with the run's memory and audit log, so
   * a UI can show them while the run is still in progress.
   */
  onStart?: (run: { memory: MemoryManager; auditLog: AuditLog }) => void;
  /**
   * Current version of a node. The runner works from a snapshot taken at run
   * start; before retrying a failed node it asks for the node again, so a fix
   * made while the error prompt was open (new prompt, uploaded file) is used.
   */
  getNode?: (nodeId: Id) => TypedNode | undefined;
  /**
   * 'hold': end the run before a Human Review node starts, and report it as
   * `heldAt`. Unset, a run with nobody to ask auto-approves.
   */
  reviewPolicy?: 'hold';
  /** Global memory for this run only; the page-wide one when unset */
  globalMemory?: MemoryManager;
  /** Leave out the waits that let a person watch a run */
  unpaced?: boolean;
}

interface NodeExecutionContext {
  nodesById: Record<Id, TypedNode>;
  /** Resolves the upstream outputs a node should receive right now */
  getInputs: (nodeId: Id) => string[];
  loopIterations: Record<Id, number>;
  loopExited: Record<Id, boolean>;
  mockCalls: Record<Id, number>;
  routerDecisions: Record<Id, string>;
  executionControl: { current: ExecutionStatus };
  workflowMemory: MemoryManager;
  globalMemory?: MemoryManager;
  pacing: MockPacing;
  auditLog: AuditLog;
  reviewDecisionRef?: { current: ReviewDecisionResult | null };
  options?: RunOptions;
  nodeStatsBuffer: NodeStats[];
  nodeTokenData: Record<string, { promptTokens: number; completionTokens: number; costUsd: number }>;
  /** What a Score node made of its input in the execution now finishing */
  nodeScores: Record<string, Score>;
  emitter: ExecutionEventEmitter;
  signal: AbortSignal;
}

/**
 * Execute a single node and return its output
 * Throws an error if execution fails
 */
async function executeNode(
  nodeId: Id,
  context: NodeExecutionContext
): Promise<string> {
  const { nodesById, getInputs, loopIterations, loopExited, routerDecisions,
          workflowMemory, auditLog, executionControl, options, emitter } = context;
  const node = nodesById[nodeId];

  // Emit start — bridge translates to setNodes executionState: 'executing'
  emitter.emit({ type: 'node:start', nodeId });

  try {
    const executor = getNodeExecutor(node.type!);
    if (!executor) {
      throw new Error(`No executor registered for node type: "${node.type}"`);
    }

    const inputs = getInputs(nodeId);

    // A node that calls no model would finish in an instant: hold it long enough to be seen running
    if (pacedAsPlainNode(node.type, node.data as Record<string, unknown>)) {
      await mockPause(context.pacing.nodeMs, { signal: context.signal, executionControl });
    }

    const result = await executor.execute({
      nodeId,
      nodeType: node.type!,
      nodeData: node.data as Record<string, unknown>,
      inputs,
      context: {
        workflowMemory,
        globalMemory: context.globalMemory,
        pacing: context.pacing,
        auditLog,
        emitter,
        executionControl,
        loopIterations,
        loopExited,
        mockCalls: context.mockCalls,
        reviewDecision: context.reviewDecisionRef,
        options,
        signal: context.signal,
      },
    });

    // Apply dataPatch (emits node:data event for bridge to handle)
    if (result.dataPatch) {
      // Extract tokenData for stats tracking before emitting
      const { tokenData, ...nodePatch } = result.dataPatch as { tokenData?: Record<string, { promptTokens: number; completionTokens: number; costUsd: number }>; [key: string]: unknown };

      if (tokenData) {
        // Store token data in context for RunStats calculation
        Object.assign(context.nodeTokenData, tokenData);
      }

      // Record the router's decision where the scheduler can see it. The patch
      // below only reaches the UI; nodesById is a snapshot from run start.
      if (node.type === 'router' && typeof nodePatch.executedRoute === 'string') {
        routerDecisions[nodeId] = nodePatch.executedRoute;
      }

      // A Score node's score goes on this execution's stats entry as well as to the UI
      if (node.type === 'score' && typeof nodePatch.lastScore === 'object' && nodePatch.lastScore !== null) {
        context.nodeScores[nodeId] = nodePatch.lastScore as Score;
      }

      if (Object.keys(nodePatch).length > 0) {
        emitter.emit({ type: 'node:data', nodeId, patch: nodePatch });
      }
    }

    emitter.emit({ type: 'node:complete', nodeId, output: result.output });
    return result.output;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    emitter.emit({ type: 'node:error', nodeId, error: errorMessage });
    throw error;
  }
}

/**
 * Build a RunStats summary from per-node stats collected during execution.
 * `totalLatencyMs` is the elapsed time of the run: nodes in a wave run
 * concurrently, so their latencies do not add up to it.
 */
function buildRunStats(buffer: NodeStats[], totalLatencyMs: number, waitingMs: number, provider?: string): RunStats {
  const promptTokens = buffer.reduce((sum, n) => sum + n.promptTokens, 0);
  const completionTokens = buffer.reduce((sum, n) => sum + n.completionTokens, 0);
  const totalCostUsd = buffer.reduce((sum, n) => sum + n.costUsd, 0);
  return {
    provider: provider ?? '',
    totalLatencyMs,
    waitingMs,
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    totalCostUsd,
    nodes: [...buffer],
  };
}

/**
 * Executes the graph in waves. Each wave runs every node whose dependencies
 * are satisfied, in parallel; for a plain DAG the waves are exactly the
 * dependency levels from `groupNodesByLevel`.
 *
 * Branching is resolved as the run progresses:
 * - Router: only nodes reachable through the selected route are scheduled.
 * - Loop: on "continue" the loop body runs again and the loop node is
 *   re-evaluated once the body has finished; on "exit" the exit branch runs.
 *
 * All React state interaction is removed — callers pass an ExecutionEngine
 * (emitter + control refs) and subscribe to events via the emitter.
 */
export async function runParallel(
  nodes: TypedNode[],
  allEdges: Edge[],
  engine: ExecutionEngine,
  options?: RunOptions,
): Promise<{ memory: MemoryManager; auditLog: AuditLog; stats: RunStats; heldAt?: Id }> {
  const { emitter, control: executionControl, errorRecovery: errorRecoveryAction, reviewDecision: reviewDecisionRef } = engine;
  const runStartedAt = Date.now();
  const errorPolicy = engine.errorPolicy ?? 'ask';
  const pacing: MockPacing = engine.unpaced
    ? { thinkMs: 0, streamMs: 0, tickMs: 0, judgeMs: 0, nodeMs: 0 }
    : getMockPacing();

  // Create a workflow-scoped MemoryManager for this execution run
  const workflowMemory = new MemoryManager('workflow');

  // Create a fresh AuditLog for this execution run
  const auditLog = new AuditLog();

  engine.onStart?.({ memory: workflowMemory, auditLog });

  // Build lookup maps
  const nodesById: Record<Id, TypedNode> = nodes.reduce(
    (acc, node) => {
      acc[node.id] = node;
      return acc;
    },
    {} as Record<Id, TypedNode>,
  );

  // Ignore edges that point at nodes which no longer exist
  const edges = allEdges.filter(e => nodesById[e.source as Id] && nodesById[e.target as Id]);
  if (edges.length !== allEdges.length) {
    emitter.emit({ type: 'log:append', message:
      `⚠️ Ignoring ${allEdges.length - edges.length} connection(s) to missing nodes.`
    });
  }

  // Loop nodes intentionally create cycles (body → loop). For each loop, find its
  // body — every node reachable from the "continue" handle without passing back
  // through the loop — and the back-edges that return from the body to the loop.
  const loopBodies: Record<Id, Set<Id>> = {};
  const backEdgesByLoop: Record<Id, Edge[]> = {};
  const backEdgeIds = new Set<string>();
  for (const loopNode of nodes.filter(n => n.type === 'loop')) {
    const bodyNodes = new Set<Id>();
    const queue: Id[] = [];
    const visit = (target: Id) => {
      if (target !== loopNode.id && !bodyNodes.has(target)) {
        bodyNodes.add(target);
        queue.push(target);
      }
    };
    edges
      .filter(e => e.source === loopNode.id && e.sourceHandle === 'continue')
      .forEach(e => visit(e.target as Id));
    while (queue.length > 0) {
      const cur = queue.shift()!;
      edges.filter(e => e.source === cur).forEach(e => visit(e.target as Id));
    }
    loopBodies[loopNode.id] = bodyNodes;
    backEdgesByLoop[loopNode.id] = edges.filter(
      e => bodyNodes.has(e.source as Id) && e.target === loopNode.id
    );
    backEdgesByLoop[loopNode.id].forEach(e => backEdgeIds.add(e.id));
  }

  // Forward edges: everything except loop back-edges. These define dependencies.
  const forwardEdges = backEdgeIds.size > 0 ? edges.filter(e => !backEdgeIds.has(e.id)) : edges;

  // Compute topological ordering and detect cycles
  const { order: topologicalOrder, hasCycle, cycles } = topoSort(nodes, forwardEdges);

  const forwardIncoming: Record<Id, Edge[]> = {};
  nodes.forEach(node => { forwardIncoming[node.id] = []; });
  forwardEdges.forEach(edge => forwardIncoming[edge.target as Id].push(edge));

  const nodeOutputs: Record<Id, string> = {};

  // Per-node stats accumulator (populated after each wave's Promise.allSettled)
  const nodeStatsBuffer: NodeStats[] = [];

  // Time the run spent waiting on a person: paused, or at the error prompt
  let waitingMs = 0;

  const finish = () => ({
    memory: workflowMemory,
    auditLog,
    stats: buildRunStats(nodeStatsBuffer, Date.now() - runStartedAt, waitingMs, options?.providerOverride),
  });

  if (hasCycle) {
    // A cycle that is not a loop body can never be scheduled: its nodes wait on
    // each other forever. Refuse to run and point at the nodes involved, rather
    // than running half the graph and leaving the rest idle without explanation.
    const nameOf = (id: Id) => {
      const node = nodesById[id];
      return (node?.data as { name?: string } | undefined)?.name || node?.type || id;
    };
    const cycleNodeIds = Array.from(cycles).filter(id => nodesById[id]);
    const message = 'This node is part of a cycle. Remove a connection, or use a Loop node to repeat steps.';

    for (const nodeId of cycleNodeIds) {
      emitter.emit({ type: 'node:error', nodeId, error: message });
      nodeStatsBuffer.push({
        nodeId,
        nodeName: nameOf(nodeId),
        nodeType: nodesById[nodeId].type ?? 'unknown',
        status: 'error',
        latencyMs: 0,
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        errorMessage: message,
      });
    }

    emitter.emit({ type: 'log:append', message:
      `❌ Cannot run: these nodes form a cycle: ${cycleNodeIds.map(nameOf).join(', ')}. ` +
      `Remove one of the connections between them, or use a Loop node to repeat steps.`
    });
    return finish();
  }

  // Dependency levels of the full graph (informational — actual scheduling is
  // decided wave by wave below, once router and loop decisions are known)
  const levels = groupNodesByLevel(topologicalOrder, forwardEdges);

  emitter.emit({ type: 'log:append', message: `🚀 Executing ${levels.length} level(s) with parallel nodes...` });

  const STEP_DELAY_MS = 200;
  const GLOBAL_ITERATION_LIMIT = 1000;

  // Nodes that have run in the current pass (loop bodies are removed again on "continue")
  const executedNodes = new Set<Id>();

  // Number of body passes each loop has started
  const loopIterations: Record<Id, number> = {};

  // Mock replies given per agent. Not reset between loop passes: a scripted
  // agent moves on to its next reply each time the body runs
  const mockCalls: Record<Id, number> = {};

  // Branching decisions made during this run (authoritative; nodesById is a snapshot)
  const loopExited: Record<Id, boolean> = {};
  const routerDecisions: Record<Id, string> = {};
  const openLoops = new Set<Id>();
  const decisions: BranchDecisions = { routerDecisions, loopExited, openLoops };

  // Loops that chose "continue" and are waiting for their body before re-evaluating
  const loopsAwaitingBody = new Set<Id>();

  // Track global iteration count to prevent infinite loops
  let globalIterationCount = 0;

  // Failed nodes the user chose to skip (or that were skipped by policy)
  let skippedErrors = 0;
  // Nodes that are done but produced nothing: skipped after failing, or not
  // run because nothing reached them
  const withoutOutput = new Set<Id>();
  // A router or loop has made a decision, so edges are being coloured by branch
  let branched = false;

  // Side channel for token/cost data from agent execution
  const nodeTokenData: Record<string, { promptTokens: number; completionTokens: number; costUsd: number }> = {};
  // The same for scores
  const nodeScores: Record<string, Score> = {};

  // Read through a function so TypeScript does not narrow the ref across awaits
  const isCancelled = () => (executionControl.current as ExecutionStatus) === 'cancelled';

  // Cancelling flips `executionControl`; this turns that into an abort signal so
  // provider calls and streams in flight stop instead of running to completion.
  const abortController = new AbortController();
  const CANCEL_POLL_MS = 50;
  const untilSettledOrCancelled = async <T,>(work: Promise<T>): Promise<T> => {
    const watcher = setInterval(() => {
      if (isCancelled()) abortController.abort();
    }, CANCEL_POLL_MS);
    try {
      return await work;
    } finally {
      clearInterval(watcher);
      if (isCancelled()) abortController.abort();
    }
  };

  /** Ask the user what to do about a failed node. A cancel counts as abort. */
  const askForRecovery = async (
    nodeId: Id,
    nodeName: string,
    message: string,
  ): Promise<'retry' | 'skip' | 'abort'> => {
    errorRecoveryAction.current = null;
    emitter.emit({ type: 'error-recovery:request', nodeId, nodeName, message });

    const askedAt = Date.now();
    while (errorRecoveryAction.current === null && !isCancelled()) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    waitingMs += Date.now() - askedAt;

    const action = isCancelled() ? 'abort' : errorRecoveryAction.current ?? 'abort';
    errorRecoveryAction.current = null;
    return action;
  };

  const cancelled = () => {
    emitter.emit({ type: 'log:append', message: "🛑 Execution cancelled." });
    emitter.emit({ type: 'execution:cancelled' });
    return finish();
  };

  /**
   * Upstream outputs for a node. A loop that has been through its body receives
   * the body's latest output (the feedback) instead of its original input, so
   * each iteration builds on the previous one.
   */
  const getInputs = (nodeId: Id): string[] => {
    const outputsOf = (incoming: Edge[]) => incoming
      .filter(edge => getEdgeSelection(edge, nodesById, decisions) !== 'rejected')
      .map(edge => nodeOutputs[edge.source as Id])
      .filter((v): v is string => v != null);

    const feedback = outputsOf(backEdgesByLoop[nodeId] ?? []);
    return feedback.length > 0 ? feedback : outputsOf(forwardIncoming[nodeId]);
  };

  /**
   * Nodes that can run now, given the decisions made so far.
   *
   * A node is unreachable when every incoming edge comes from a rejected branch
   * or from another unreachable node. A reachable node is ready once none of its
   * incoming edges is still waiting — on a node that has yet to run, or on a
   * decision (router route, loop exit) that has yet to be made.
   */
  const getReadyNodes = (): { ready: Id[]; unreachable: Set<Id> } => {
    // Pass 1: which nodes can no longer be reached, and which are still waiting
    const unreachable = new Set<Id>();
    const waiting = new Set<Id>();

    for (const nodeId of topologicalOrder) {
      const incoming = forwardIncoming[nodeId];
      let live = incoming.length === 0;

      for (const edge of incoming) {
        const sourceId = edge.source as Id;
        if (unreachable.has(sourceId)) continue;
        const selection = getEdgeSelection(edge, nodesById, decisions);
        if (selection === 'rejected') continue;
        live = true;
        if (selection === 'undecided' || !executedNodes.has(sourceId)) waiting.add(nodeId);
      }

      if (!live) unreachable.add(nodeId);
    }

    // Pass 2: pick the nodes to run (loop re-entry needs the full unreachable set)
    const ready = topologicalOrder.filter(nodeId => {
      if (unreachable.has(nodeId) || waiting.has(nodeId)) return false;

      if (loopsAwaitingBody.has(nodeId)) {
        // Re-evaluate the loop once every back-edge that can still fire has fired
        const backSources = backEdgesByLoop[nodeId]
          .map(edge => edge.source as Id)
          .filter(sourceId => !unreachable.has(sourceId));
        return backSources.length > 0 && backSources.every(sourceId => executedNodes.has(sourceId));
      }

      return !executedNodes.has(nodeId);
    });

    return { ready, unreachable };
  };

  /** Forget everything a loop body did so the next pass starts clean. */
  const resetLoopBody = (loopNodeId: Id) => {
    for (const bodyNodeId of loopBodies[loopNodeId]) {
      executedNodes.delete(bodyNodeId);
      withoutOutput.delete(bodyNodeId);
      delete nodeOutputs[bodyNodeId];
      delete routerDecisions[bodyNodeId];
      delete loopExited[bodyNodeId];
      delete loopIterations[bodyNodeId];
      loopsAwaitingBody.delete(bodyNodeId);
    }
  };

  /**
   * A node with nothing to work on because the node (or every node) feeding it
   * failed and was skipped. It is not run: a live agent would be paid to read
   * nothing, and a router would only fail in turn. A Result still runs, to say
   * that nothing reached it.
   */
  const isStarved = (nodeId: Id): boolean => {
    if (nodesById[nodeId].type === 'result') return false;
    const feedsIt = [...forwardIncoming[nodeId], ...(backEdgesByLoop[nodeId] ?? [])]
      .some(edge => withoutOutput.has(edge.source as Id));
    return feedsIt && getInputs(nodeId).length === 0;
  };

  // Execute wave by wave until nothing is left to run
  for (let waveIndex = 0; ; waveIndex++) {
    const { ready } = getReadyNodes();

    const nodesToExecute: Id[] = [];
    for (const nodeId of ready) {
      if (!isStarved(nodeId)) {
        nodesToExecute.push(nodeId);
        continue;
      }
      const name = (nodesById[nodeId].data as { name?: string }).name || nodesById[nodeId].type || nodeId;
      emitter.emit({ type: 'log:append', message: `⏭️ ${name} not run: nothing reached it.` });
      executedNodes.add(nodeId);
      withoutOutput.add(nodeId);
      loopsAwaitingBody.delete(nodeId);
    }

    if (ready.length > 0 && nodesToExecute.length === 0) {
      continue;
    }

    if (nodesToExecute.length === 0) {
      break;
    }

    // Check global iteration limit
    globalIterationCount++;
    if (globalIterationCount > GLOBAL_ITERATION_LIMIT) {
      emitter.emit({ type: 'log:append', message:
        `🚨 Global iteration limit exceeded (${GLOBAL_ITERATION_LIMIT}). ` +
        `This likely indicates an infinite loop. Aborting execution.`
      });
      emitter.emit({ type: 'execution:error', message: 'Global iteration limit exceeded' });
      return finish();
    }

    // Check for cancellation
    if (isCancelled()) {
      return cancelled();
    }

    // Check for pause
    if (executionControl.current === 'paused') {
      emitter.emit({ type: 'log:append', message: "⏸️  Execution paused." });

      const pausedAt = Date.now();
      while (executionControl.current === 'paused') {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      waitingMs += Date.now() - pausedAt;

      if (isCancelled()) {
        return cancelled();
      }

      emitter.emit({ type: 'log:append', message: "▶️  Execution resumed." });
    }

    if (nodesToExecute.length > 1) {
      emitter.emit({ type: 'log:append', message: `⚡ Level ${waveIndex + 1}: Executing ${nodesToExecute.length} nodes in parallel...` });
    }

    if (engine.reviewPolicy === 'hold') {
      // Before the wave starts, so nothing runs alongside or after the review
      const heldAt = nodesToExecute.find((id) => nodesById[id].type === 'human-review');
      if (heldAt) return { ...finish(), heldAt };
    }

    const context: NodeExecutionContext = {
      nodesById,
      getInputs,
      loopIterations,
      loopExited,
      mockCalls,
      routerDecisions,
      executionControl,
      workflowMemory,
      globalMemory: engine.globalMemory,
      pacing,
      auditLog,
      reviewDecisionRef,
      options,
      nodeStatsBuffer,
      nodeTokenData,
      nodeScores,
      emitter,
      signal: abortController.signal,
    };

    // Execute all nodes in this wave in parallel. Each node is timed on its own:
    // the wave only settles when its slowest node does.
    const nodeLatencies: Record<string, number> = {};
    const results = await untilSettledOrCancelled(Promise.allSettled(
      nodesToExecute.map(async (nodeId) => {
        const startedAt = Date.now();
        try {
          return await executeNode(nodeId, context);
        } finally {
          nodeLatencies[nodeId] = Date.now() - startedAt;
        }
      })
    ));

    // A cancel that arrived while nodes were running wins over anything they returned
    if (isCancelled()) {
      return cancelled();
    }

    // Track if this wave made any branching decisions
    let hasRouterInWave = false;
    let hasLoopInWave = false;

    // Process results and handle errors
    for (let i = 0; i < nodesToExecute.length; i++) {
      const nodeId = nodesToExecute[i];
      const result = results[i];
      const node = nodesById[nodeId];

      // Capture per-node stats
      const latencyMs = nodeLatencies[nodeId] ?? 0;
      // Taken, not just read: a node can run again (loop pass, retry) and must
      // not be charged for an earlier attempt's tokens
      const tokenData = context.nodeTokenData[nodeId];
      delete context.nodeTokenData[nodeId];
      // Taken for the same reason: a pass that gave no score must not show the last one's
      const score = context.nodeScores[nodeId];
      delete context.nodeScores[nodeId];
      context.nodeStatsBuffer.push({
        nodeId,
        nodeName: (node?.data as { name?: string })?.name ?? nodeId,
        nodeType: node?.type ?? 'unknown',
        status: result.status === 'fulfilled' ? 'completed' : 'error',
        latencyMs,
        promptTokens: tokenData?.promptTokens ?? 0,
        completionTokens: tokenData?.completionTokens ?? 0,
        costUsd: tokenData?.costUsd ?? 0,
        errorMessage: result.status === 'rejected'
          ? (result.reason instanceof Error ? result.reason.message : String(result.reason))
          : undefined,
        ...(score && result.status === 'fulfilled' ? { score } : {}),
      });

      if (node.type === 'router') {
        hasRouterInWave = true;
      } else if (node.type === 'loop') {
        hasLoopInWave = true;
      }

      if (result.status === 'fulfilled') {
        // Node succeeded, store output
        executedNodes.add(nodeId);
        nodeOutputs[nodeId] = result.value;

        if (node.type === 'loop') {
          loopsAwaitingBody.delete(nodeId);

          if (!loopExited[nodeId] && backEdgesByLoop[nodeId].length === 0) {
            // Nothing leads back to the loop, so it could never be re-evaluated
            const loopName = (node.data as { name?: string }).name || 'Loop';
            emitter.emit({ type: 'log:append', message:
              `⚠️ ${loopName}: nothing on the "continue" branch connects back to the loop — exiting after one pass.`
            });
            // The body still runs once, as ordinary downstream nodes
            loopExited[nodeId] = true;
            openLoops.add(nodeId);
            emitter.emit({ type: 'node:data', nodeId, patch: { executedExit: true, exitReason: 'no-return' } });
          } else if (!loopExited[nodeId]) {
            // Run the body (again), then come back to this loop node
            resetLoopBody(nodeId);
            loopsAwaitingBody.add(nodeId);
          }
        }
      } else {
        // Node failed, handle error
        const nodeData = node.data as { name?: string };
        const nodeName = nodeData.name || node.type || 'Unknown Node';
        const errorMessage = result.reason instanceof Error ? result.reason.message : String(result.reason);

        emitter.emit({ type: 'log:append', message: `❌ ${nodeName}: ${errorMessage}` });

        const action = errorPolicy === 'ask'
          ? await askForRecovery(nodeId, nodeName, errorMessage)
          : 'skip';

        if (action === 'abort') {
          return cancelled();
        }

        if (action === 'retry') {
          // Leave the node un-executed: the next wave picks it up again, with
          // whatever was changed on it while the error prompt was open
          const fresh = engine.getNode?.(nodeId);
          if (fresh) nodesById[nodeId] = fresh;
          emitter.emit({ type: 'log:append', message: `🔄 Retrying ${nodeName}...` });
        } else {
          // Skip: downstream nodes run without this node's output, and one
          // that is left with no input at all is not run (see isStarved)
          emitter.emit({ type: 'log:append', message: `⏭️ Skipped ${nodeName}.` });
          skippedErrors++;
          executedNodes.add(nodeId);
          withoutOutput.add(nodeId);
          loopsAwaitingBody.delete(nodeId);
        }
      }
    }

    if (!engine.unpaced) await new Promise((resolve) => setTimeout(resolve, STEP_DELAY_MS));

    // Once a router or loop has decided, show which branches are active. Every
    // later wave refreshes it, so an edge turns green when its source has run
    if (hasRouterInWave || hasLoopInWave) branched = true;
    if (branched) {
      const { unreachable } = getReadyNodes();
      const dimmed = { stroke: '#6b7183', strokeWidth: 1, opacity: 0.35 };
      const taken = { stroke: '#4ade9b', strokeWidth: 2, opacity: 1 };
      // A loop that has exited rejects its "continue" branch, which stops the
      // body being scheduled again. The body still ran, so it stays highlighted.
      const iteratedAndExited = (loopId: Id) =>
        loopExited[loopId] === true && !openLoops.has(loopId) && (loopIterations[loopId] ?? 0) > 0;
      const ranInExitedLoop = (nodeId: Id) => executedNodes.has(nodeId) &&
        Object.keys(loopBodies).some(loopId => iteratedAndExited(loopId as Id) && loopBodies[loopId as Id].has(nodeId));

      const edgeStyleUpdates = edges.flatMap(edge => {
        const sourceId = edge.source as Id;
        // Everything downstream of a branch that was not taken
        if (unreachable.has(sourceId) && !ranInExitedLoop(sourceId)) {
          return [{ edgeId: edge.id, style: dimmed, animated: false }];
        }
        const sourceType = nodesById[sourceId]?.type;
        const selection = getEdgeSelection(edge, nodesById, decisions);
        if (selection === 'selected') {
          // Not carrying anything yet: its source is still to run (or was skipped after an error)
          if (!executedNodes.has(sourceId) || withoutOutput.has(sourceId)) return [];
          // Solid green: motion is kept for edges feeding a node that is running (see flowing-edges.ts)
          return [{ edgeId: edge.id, style: taken, animated: false }];
        }
        if (sourceType === 'loop' && edge.sourceHandle === 'continue' && iteratedAndExited(sourceId)) {
          return [{ edgeId: edge.id, style: taken, animated: false }];
        }
        // Dim a branch only once its source has actually decided
        const decided = sourceType === 'router'
          ? routerDecisions[edge.source as Id] !== undefined
          : loopExited[edge.source as Id] !== undefined;
        return decided
          ? [{ edgeId: edge.id, style: dimmed, animated: false }]
          : [];
      });

      if (edgeStyleUpdates.length > 0) {
        emitter.emit({ type: 'edge:style', updates: edgeStyleUpdates });
      }
    }
  }

  const result = finish();
  // An all-mock run costs nothing, so there is no total to report
  const cost = result.stats.totalCostUsd > 0 ? ` Total cost: $${result.stats.totalCostUsd.toFixed(6)}` : '';
  const closing = skippedErrors > 0
    ? `⚠️ Done with ${skippedErrors} skipped error${skippedErrors === 1 ? '' : 's'}.`
    : '✅ Done.';
  emitter.emit({ type: 'log:append', message: closing + cost });

  return result;
}
