'use client';
import { promptFieldsByNode, promptFieldsOf, withPromptsAsRun } from '@/lib/prompt-versions/ran-with';
import { create } from 'zustand';
import { isDemo } from '@/lib/demo';
import type { Edge } from '@xyflow/react';
import type { TypedNode, NodeData, RunStats, ModelCall, Score } from '@/types';
import { lastScores } from '@/lib/score/from-stats';
import type { ExecutionStatus, RunOptions, ExecutionEngine } from '@/lib/execution/parallel-runner';
import { runParallel } from '@/lib/execution/parallel-runner';
import { ExecutionEventEmitter, createLogReducer } from '@/lib/execution/events';
import type { CompareProvider } from '@/lib/execution/compare-runner';
import { resolvePair, type ResolvedPair, type VersionPair } from '@/lib/prompt-versions/compare-pair';
import type { LoopData } from '@/types';
import type { MemoryManager } from '@/lib/execution/memory-manager';
import type { AuditLog } from '@/lib/execution/audit-log';

interface WorkflowState {
  // Graph
  nodes: TypedNode[];
  edges: Edge[];
  selectedId: string | null;

  // Execution
  executionStatus: ExecutionStatus;
  logs: string[];
  currentError: { nodeId: string; nodeName: string; message: string } | null;
  reviewRequest: import('@/lib/execution/events').ReviewRequest | null;
  /** A batch is running (kept by `lib/store/batch-store.ts`): no single or compare run can start */
  batchActive: boolean;
  /** Memory and audit log of the current (or most recent) single run */
  runMemory: MemoryManager | null;
  runAuditLog: AuditLog | null;
  /** What each model call of the current (or last) run was given, in order */
  runCalls: ModelCall[];

  // Compare mode
  compareMode: boolean;
  compareProviders: CompareProvider[];
  compareLogs: string[][];
  /**
   * Compare runs two versions of one agent's prompt, not the models in `compareProviders`.
   * References, read when a run starts: see `activeVersionCompare`
   */
  versionCompare: VersionPair | null;
  /** The version compare as its run started, while that run is going: what the lanes on screen are, whatever is edited meanwhile */
  versionRun: ResolvedPair | null;
  runStats: RunStats[] | null;
  statsOpen: boolean;
  /** Render markdown in model output in the console (off: exact text) */
  consoleMarkdown: boolean;

  // Settings
  settingsOpen: boolean;

  // Workflow metadata
  workflowName: string;
  /** Whether the undo history has a step to go back or forward to (kept by `lib/store/workflow-history.ts`) */
  canUndo: boolean;
  canRedo: boolean;
  /**
   * Id of the workflow on the canvas. Every swap of the canvas gives a new one
   * (see `replaceWorkflow`); null only before persistence has started.
   */
  workflowId: string | null;
  /** Why the last autosave to the browser failed; null when saving works */
  saveError: string | null;

  // Execution control (mutable ref-like objects — same shape as React.MutableRefObject)
  executionControl: { current: ExecutionStatus };
  errorRecoveryAction: { current: 'retry' | 'skip' | 'abort' | null };
  reviewDecision: { current: import('@/lib/execution/node-executor').ReviewDecisionResult | null };
  compareControls: Array<{ current: ExecutionStatus }>;

  // Actions
  setNodes: (updater: TypedNode[] | ((prev: TypedNode[]) => TypedNode[])) => void;
  setEdges: (updater: Edge[] | ((prev: Edge[]) => Edge[])) => void;
  setSelectedId: (id: string | null) => void;
  setLogs: (updater: string[] | ((prev: string[]) => string[])) => void;
  setExecutionStatus: (status: ExecutionStatus) => void;
  setCurrentError: (
    error:
      | { nodeId: string; nodeName: string; message: string }
      | null
      | ((prev: { nodeId: string; nodeName: string; message: string } | null) =>
          { nodeId: string; nodeName: string; message: string } | null)
  ) => void;
  setCompareMode: (mode: boolean) => void;
  /** A pair switches Compare on and to two columns; null gives the model list its columns back. Refused in the demo */
  setVersionCompare: (pair: VersionPair | null) => void;
  setCompareProviders: (providers: CompareProvider[]) => void;
  setCompareLogs: (updater: string[][] | ((prev: string[][]) => string[][])) => void;
  setRunStats: (stats: RunStats[] | null) => void;
  setStatsOpen: (open: boolean) => void;
  setConsoleMarkdown: (on: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setWorkflowName: (name: string) => void;
  setWorkflowId: (id: string | null) => void;
  setSaveError: (message: string | null) => void;
  setCompareControls: (controls: Array<{ current: ExecutionStatus }>) => void;
  setReviewRequest: (req: import('@/lib/execution/events').ReviewRequest | null) => void;
  setReviewDecision: (decision: import('@/lib/execution/node-executor').ReviewDecisionResult | null) => void;
  updateNodeData: (nodeId: string, patch: Partial<NodeData>) => void;
  /**
   * Swap the canvas for another workflow (template, import, restore, clear).
   * Stops a run in flight and clears everything the previous workflow's runs
   * left behind: console, compare columns, stats, memory and audit trail.
   * The workflow gets a new id unless one is passed (a saved workflow being
   * opened, or Clear, which empties the same workflow).
   */
  replaceWorkflow: (workflow: { nodes: TypedNode[]; edges: Edge[]; name?: string; id?: string }) => void;
  /**
   * Switches everything that calls a model (agents and LLM judges) between mock
   * and live: on the given nodes, or on the whole workflow.
   */
  setAgentsMode: (mode: 'mock' | 'live', nodeIds?: string[]) => void;
  /**
   * Nodes waiting for the user to confirm the switch to live (`nodeIds`
   * omitted: the whole workflow). Null when no confirmation is open.
   */
  pendingLive: { nodeIds?: string[] } | null;
  /** Switches agents to live, after the cost warning unless it was dismissed for good */
  requestLive: (nodeIds?: string[]) => void;
  confirmLive: () => void;
  cancelLive: () => void;
  /** Start a run. The store owns the whole status lifecycle; callers just call this. */
  run: (options?: RunOptions) => Promise<void>;
  pause: () => void;
  resume: () => void;
  cancel: () => void;
}

export const initialWorkflowState = {
  nodes: [] as TypedNode[],
  edges: [] as Edge[],
  selectedId: null as string | null,
  executionStatus: 'idle' as ExecutionStatus,
  batchActive: false,
  logs: [] as string[],
  currentError: null as { nodeId: string; nodeName: string; message: string } | null,
  runMemory: null as MemoryManager | null,
  runAuditLog: null as AuditLog | null,
  runCalls: [] as ModelCall[],
  compareMode: false,
  compareProviders: [
    { model: 'openai/gpt-6.2-sol', displayName: 'GPT-6.2 Sol', isLocked: false },
    { model: 'anthropic/claude-sonnet-4-6', displayName: 'Claude Sonnet 4.6', isLocked: false },
  ] as CompareProvider[],
  compareLogs: [[], []] as string[][],
  versionCompare: null as VersionPair | null,
  versionRun: null as ResolvedPair | null,
  runStats: null as RunStats[] | null,
  statsOpen: false,
  consoleMarkdown: true,
  settingsOpen: false,
  workflowName: 'Untitled',
  canUndo: false,
  canRedo: false,
  workflowId: null as string | null,
  saveError: null as string | null,
  executionControl: { current: 'idle' as ExecutionStatus },
  errorRecoveryAction: { current: null as 'retry' | 'skip' | 'abort' | null },
  reviewDecision: { current: null as import('@/lib/execution/node-executor').ReviewDecisionResult | null },
  compareControls: [{ current: 'idle' as ExecutionStatus }, { current: 'idle' as ExecutionStatus }],
  reviewRequest: null as import('@/lib/execution/events').ReviewRequest | null,
};

/**
 * Wire an ExecutionEventEmitter to store state setters.
 * Returns a cleanup function that removes all subscriptions.
 */
function createStoreBridge(
  emitter: ExecutionEventEmitter,
  store: {
    setLogs: WorkflowState['setLogs'];
    setNodes: WorkflowState['setNodes'];
    setEdges: WorkflowState['setEdges'];
    setCurrentError: WorkflowState['setCurrentError'];
    setReviewRequest: WorkflowState['setReviewRequest'];
    addModelCall: (call: ModelCall) => void;
  }
): () => void {
  const unsubs: Array<() => void> = [];

  const logReducer = createLogReducer();

  unsubs.push(emitter.on('log:append', (e) => {
    store.setLogs(logs => logReducer.append(logs, e.message, e.id));
  }));

  unsubs.push(emitter.on('model:call', (e) => {
    store.addModelCall(e.call);
  }));

  unsubs.push(emitter.on('log:update', (e) => {
    store.setLogs(logs => logReducer.update(logs, e.id, e.message));
  }));

  unsubs.push(emitter.on('node:start', (e) => {
    if (e.type === 'node:start') store.setNodes(nodes => nodes.map(n =>
      n.id === e.nodeId ? { ...n, data: { ...n.data, executionState: 'executing' as const } } : n
    ));
  }));

  unsubs.push(emitter.on('node:complete', (e) => {
    if (e.type === 'node:complete') store.setNodes(nodes => nodes.map(n =>
      n.id === e.nodeId ? { ...n, data: { ...n.data, executionState: 'completed' as const } } : n
    ));
  }));

  unsubs.push(emitter.on('node:error', (e) => {
    if (e.type === 'node:error') store.setNodes(nodes => nodes.map(n =>
      n.id === e.nodeId ? { ...n, data: { ...n.data, executionState: 'error' as const, executionError: e.error } } : n
    ));
  }));

  unsubs.push(emitter.on('node:data', (e) => {
    if (e.type === 'node:data') {
      const { tokenData: _t, ...patch } = e.patch as Record<string, unknown>;
      if (Object.keys(patch).length > 0) store.setNodes(nodes => nodes.map(n =>
        n.id === e.nodeId ? { ...n, data: { ...n.data, ...patch } } : n
      ));
    }
  }));

  unsubs.push(emitter.on('edge:style', (e) => {
    if (e.type === 'edge:style') {
      store.setEdges(edges => edges.map(edge => {
        const update = e.updates.find(u => u.edgeId === edge.id);
        return update ? { ...edge, style: update.style, animated: update.animated } : edge;
      }));
    }
  }));

  unsubs.push(emitter.on('execution:cancelled', () => {
    store.setNodes(nodes => nodes.map(n => ({
      ...n,
      data: { ...n.data, executionState: 'idle' as const }
    })));
  }));

  unsubs.push(emitter.on('execution:error', () => {
    store.setNodes(nodes => nodes.map(n => ({
      ...n,
      data: { ...n.data, executionState: 'idle' as const }
    })));
  }));

  unsubs.push(emitter.on('error-recovery:request', (e) => {
    if (e.type === 'error-recovery:request') {
      store.setCurrentError({ nodeId: e.nodeId, nodeName: e.nodeName, message: e.message });
    }
  }));

  unsubs.push(emitter.on('review:request', (e) => {
    if (e.type === 'review:request') {
      store.setReviewRequest(e.request);
    }
  }));

  return () => unsubs.forEach(fn => fn());
}

/**
 * True when a node ended the run in an error state — failed and skipped, or
 * unable to run at all. A node that failed and then succeeded on retry does
 * not count: only its last attempt matters.
 */
export function hasFailedNodes(stats: RunStats): boolean {
  const lastStatus = new Map<string, string>();
  for (const node of stats.nodes) lastStatus.set(node.nodeId, node.status);
  return Array.from(lastStatus.values()).includes('error');
}

/**
 * The run currently in flight, if any. Each run gets its own control object so
 * a cancelled run can never be revived by a later status change, and `detach`
 * stops its events reaching the store the moment it is cancelled.
 */
let activeRun: { control: { current: ExecutionStatus }; detach: () => void } | null = null;

/**
 * A node with everything on it that calls a model set to `mode`: an agent, a
 * router's LLM judge, or a loop's LLM judge break condition. Other nodes are
 * returned unchanged.
 */
export function withModelCallMode(node: TypedNode, mode: 'mock' | 'live'): TypedNode {
  const data = node.data as Record<string, unknown>;
  if (node.type === 'agent') return { ...node, data: { ...data, mode } as NodeData };
  if (node.type === 'router' && data.strategy === 'llm-judge') {
    return { ...node, data: { ...data, judgeMode: mode } as NodeData };
  }
  const condition = data.breakCondition as { type?: string } | undefined;
  if (node.type === 'loop' && condition?.type === 'llm-judge') {
    return { ...node, data: { ...data, breakCondition: { ...condition, mode } } as NodeData };
  }
  if (node.type === 'score') {
    const judge = data.judge as { mode?: 'mock' | 'live' } | undefined;
    // A judge left live behind rule mode goes to mock too: switching back to it would
    // otherwise be a live call that nobody confirmed
    if (data.mode === 'judge' || (mode === 'mock' && judge?.mode === 'live')) {
      return { ...node, data: { ...data, judge: { ...judge, mode } } as NodeData };
    }
  }
  return node;
}

/** The mode of whatever on this node calls a model, or null if nothing does */
export function modelCallMode(node: TypedNode): 'mock' | 'live' | null {
  const data = node.data as Record<string, unknown>;
  if (node.type === 'agent') return (data.mode as 'mock' | 'live' | undefined) ?? 'mock';
  // An LLM judge saved without a mode always called its model
  if (node.type === 'router' && data.strategy === 'llm-judge') return (data.judgeMode as 'mock' | 'live' | undefined) ?? 'live';
  const condition = data.breakCondition as { type?: string; mode?: 'mock' | 'live' } | undefined;
  if (node.type === 'loop' && condition?.type === 'llm-judge') return condition.mode ?? 'live';
  // The Score node came with a mode: unset is a new node, which starts in mock
  if (node.type === 'score' && data.mode === 'judge') return (data.judge as { mode?: 'mock' | 'live' } | undefined)?.mode ?? 'mock';
  return null;
}

/**
 * The version compare as the nodes have it now, or null: there is none, or its pair no longer stands
 * (see `resolvePair`). A pair that does not stand is not ended until the next run starts, so that an
 * edit typed back and forth does not end it; until then nothing is named after a version or a model.
 * During its run it is the pair that is running
 */
export function activeVersionCompare(
  s: Pick<WorkflowState, 'nodes' | 'versionCompare' | 'versionRun' | 'compareMode'>,
): ResolvedPair | null {
  if (!s.compareMode) return null;
  return s.versionRun ?? resolvePair(s.nodes, s.versionCompare);
}

/** A column of the Compare screen. `detail` is the agent whose versions are compared */
export type CompareColumn = CompareProvider & { detail?: string };

/** What the columns of the Compare screen are: the two versions, or the models. Two plain lanes while a version compare's pair is gone */
export function compareColumns(
  s: Pick<WorkflowState, 'nodes' | 'versionCompare' | 'versionRun' | 'compareMode' | 'compareProviders'>,
): CompareColumn[] {
  const pair = activeVersionCompare(s);
  if (!pair) {
    if (!s.compareMode || !s.versionCompare) return s.compareProviders;
    // Their output is still the last version compare's, not any model's
    return ['Lane 1', 'Lane 2'].map(displayName => ({ model: '', displayName, isLocked: false }));
  }
  return pair.sides.map(side => ({ model: pair.model, displayName: side.label, isLocked: false, detail: pair.agentName }));
}

/** Every agent and LLM judge set to mock; nodes that call no model, or are mock already, are left as they are */
const allMock = (nodes: TypedNode[]): TypedNode[] =>
  nodes.map(n => (modelCallMode(n) === 'live' ? withModelCallMode(n, 'mock') : n));

const LIVE_WARNING_KEY = 'liveWarningDismissed';

/** Whether the user ticked "Don't show this again" on the switch-to-live warning */
export function isLiveWarningDismissed(): boolean {
  return typeof window !== 'undefined' && localStorage.getItem(LIVE_WARNING_KEY) === '1';
}

export function setLiveWarningDismissed(dismissed: boolean): void {
  if (typeof window === 'undefined') return;
  if (dismissed) localStorage.setItem(LIVE_WARNING_KEY, '1');
  else localStorage.removeItem(LIVE_WARNING_KEY);
}

const replacedListeners = new Set<() => void>();

/** Called whenever the canvas is swapped for another workflow */
export function onWorkflowReplaced(listener: () => void): () => void {
  replacedListeners.add(listener);
  return () => { replacedListeners.delete(listener); };
}

export const useWorkflowStore = create<WorkflowState>((set, get) => ({
  ...initialWorkflowState,

  setNodes: (updater) => set(state => ({
    nodes: typeof updater === 'function' ? updater(state.nodes) : updater,
  })),
  setEdges: (updater) => set(state => ({
    edges: typeof updater === 'function' ? updater(state.edges) : updater,
  })),
  setSelectedId: (id) => set({ selectedId: id }),
  setLogs: (updater) => set(state => ({
    logs: typeof updater === 'function' ? updater(state.logs) : updater,
  })),
  setExecutionStatus: (status) => set({ executionStatus: status }),
  setCurrentError: (error) => set(state => ({
    currentError: typeof error === 'function' ? error(state.currentError) : error,
  })),
  setCompareMode: (mode) => {
    // Not during its run: the lanes still streaming are versions, and coming back must not name them after models
    if (!mode && get().executionStatus === 'idle') get().setVersionCompare(null);
    set({ compareMode: mode && !isDemo() });
  },
  setVersionCompare: (pair) => {
    if (pair) {
      if (isDemo()) return;
      set({ versionCompare: pair, compareMode: true, compareLogs: [[], []] });
    } else if (get().versionCompare) {
      // Its stats go with it: they are titled by version, and nothing on screen is one any more
      set(state => ({ versionCompare: null, compareLogs: state.compareProviders.map(() => []), runStats: null }));
    }
  },
  setCompareProviders: (providers) => set({ compareProviders: providers }),
  setCompareLogs: (updater) => set(state => ({
    compareLogs: typeof updater === 'function' ? updater(state.compareLogs) : updater,
  })),
  setRunStats: (stats) => set({ runStats: stats }),
  setStatsOpen: (open) => set({ statsOpen: open }),
  setConsoleMarkdown: (on) => set({ consoleMarkdown: on }),
  setSettingsOpen: (open) => set({ settingsOpen: open && !isDemo() }),
  setWorkflowName: (name) => set({ workflowName: name }),
  setWorkflowId: (id) => set({ workflowId: id }),
  setSaveError: (message) => set({ saveError: message }),
  setCompareControls: (controls) => set({ compareControls: controls }),
  setReviewRequest: (req) => set({ reviewRequest: req }),
  setReviewDecision: (decision) => set(state => {
    state.reviewDecision.current = decision;
    return {};
  }),
  updateNodeData: (nodeId, patch) => set(state => ({
    nodes: state.nodes.map(n =>
      n.id === nodeId ? { ...n, data: { ...n.data, ...patch } as NodeData } : n
    ),
  })),

  setAgentsMode: (mode, nodeIds) => {
    // The demo has no live mode
    if (mode === 'live' && isDemo()) return;
    set(state => ({
      nodes: state.nodes.map(n => (!nodeIds || nodeIds.includes(n.id)) ? withModelCallMode(n, mode) : n),
    }));
  },

  pendingLive: null,
  requestLive: (nodeIds) => {
    if (isDemo()) return;
    if (isLiveWarningDismissed()) get().setAgentsMode('live', nodeIds);
    else set({ pendingLive: { nodeIds } });
  },
  confirmLive: () => {
    const pending = get().pendingLive;
    if (!pending) return;
    get().setAgentsMode('live', pending.nodeIds);
    set({ pendingLive: null });
  },
  cancelLive: () => set({ pendingLive: null }),

  replaceWorkflow: ({ nodes, edges, name, id }) => {
    get().cancel();
    replacedListeners.forEach(listener => listener());
    // Compare columns stop at their next checkpoint, as they do on Cancel
    get().compareControls.forEach(ref => {
      if (ref.current === 'running' || ref.current === 'paused') ref.current = 'cancelled';
    });
    set(state => ({
      nodes: isDemo() ? allMock(nodes) : nodes,
      edges,
      workflowName: name ?? state.workflowName,
      workflowId: id ?? crypto.randomUUID(),
      selectedId: null,
      executionStatus: 'idle',
      logs: [],
      // A version compare belongs to an agent of the workflow that is going away
      versionCompare: null,
      versionRun: null,
      compareLogs: (state.versionCompare ? state.compareProviders : state.compareLogs).map(() => []),
      runStats: null,
      runMemory: null,
      runAuditLog: null,
      runCalls: [],
      currentError: null,
      reviewRequest: null,
    }));
  },

  pause: () => {
    if (activeRun?.control.current !== 'running') return;
    activeRun.control.current = 'paused';
    set({ executionStatus: 'paused' });
  },

  resume: () => {
    if (activeRun?.control.current !== 'paused') return;
    activeRun.control.current = 'running';
    set({ executionStatus: 'running' });
  },

  cancel: () => {
    const run = activeRun;
    if (!run) return;
    activeRun = null;

    // The runner stops at its next checkpoint; nothing it emits from here on is shown
    run.control.current = 'cancelled';
    run.detach();

    set(state => ({
      executionStatus: 'idle',
      currentError: null,
      reviewRequest: null,
      logs: [...state.logs, '🛑 Execution cancelled.'],
      nodes: state.nodes.map(n => ({
        ...n,
        data: { ...n.data, executionState: 'idle' as const },
      })),
    }));
  },

  run: async (options?: RunOptions) => {
    // Prevent double-run. Not idle with no active run here: a compare run is in
    // flight (a cancel sets idle at once, so it never holds back the next run)
    if (activeRun || get().batchActive || get().executionStatus !== 'idle') return;

    // A workflow can reach the demo's canvas live (saved in this browser before
    // the site was a demo, or put back by undo): it still runs in mock
    if (isDemo() && get().nodes.some(n => modelCallMode(n) === 'live')) {
      set(state => ({ nodes: allMock(state.nodes) }));
    }

    // Every run gets a fresh control object (see activeRun)
    const executionControl: { current: ExecutionStatus } = { current: 'running' };
    const { errorRecoveryAction, reviewDecision, setRunStats } = get();
    errorRecoveryAction.current = null;
    reviewDecision.current = null;
    set({
      executionControl,
      executionStatus: 'running',
      currentError: null,
      reviewRequest: null,
      // The previous run's stats would otherwise stay up until this one finishes
      runStats: null,
      runCalls: [],
    });

    // Pre-execution: clear logs, reset node/edge states left by the previous run
    get().setLogs([]);
    get().setNodes(get().nodes.map(node => {
      const base = { ...node, data: { ...node.data, executionState: 'idle' as const, executionError: undefined } };
      if (node.type === 'loop') {
        return { ...base, data: { ...base.data, currentIteration: 0, executedExit: false, exitReason: undefined } as LoopData & { executionState: 'idle'; executionError: undefined } };
      }
      if (node.type === 'router') {
        return { ...base, data: { ...base.data, executedRoute: undefined } };
      }
      if (node.type === 'result') {
        return { ...base, data: { ...base.data, empty: undefined } };
      }
      // A node this run does not reach must not show the last run's score
      if (node.type === 'score') {
        return { ...base, data: { ...base.data, lastScore: undefined, scoreError: undefined } };
      }
      return base;
    }));
    get().setEdges(get().edges.map(edge => ({
      ...edge,
      // Neutral but clearly visible; branch highlighting is applied during the run
      style: { stroke: '#6b7183', strokeWidth: 1.5, opacity: 1 },
      animated: false,
    })));

    // Create emitter and bridge
    const emitter = new ExecutionEventEmitter();

    // Collect node outputs for history save
    const collectedOutputs = new Map<string, string>();
    const unsubOutputs = emitter.on('node:complete', (e) => {
      if (e.type === 'node:complete') collectedOutputs.set(e.nodeId, e.output);
    });

    // The runner gave up (e.g. runaway loop) without throwing
    let runnerReportedError = false;
    const unsubError = emitter.on('execution:error', () => { runnerReportedError = true; });

    const cleanup = createStoreBridge(emitter, {
      setLogs: get().setLogs,
      setNodes: get().setNodes,
      setEdges: get().setEdges,
      setCurrentError: get().setCurrentError,
      setReviewRequest: get().setReviewRequest,
      addModelCall: (call) => set(state => ({ runCalls: [...state.runCalls, call] })),
    });

    activeRun = { control: executionControl, detach: () => { unsubOutputs(); unsubError(); cleanup(); } };

    // The prompt each agent runs with: an edit made during the run is not what the run used
    const startNodes = get().nodes;
    const ranWith = promptFieldsByNode(startNodes);

    const engine: ExecutionEngine = {
      emitter,
      control: executionControl,
      errorRecovery: errorRecoveryAction,
      reviewDecision,
      onStart: ({ memory, auditLog }) => set({ runMemory: memory, runAuditLog: auditLog }),
      // Asked for when a failed node is retried: what it holds now is what runs next
      getNode: (nodeId) => {
        const fresh = get().nodes.find(n => n.id === nodeId);
        const fields = fresh && promptFieldsOf(fresh);
        if (fields) ranWith.set(nodeId, fields);
        return fresh;
      },
    };

    const startedAt = Date.now();
    let finalStatus: 'completed' | 'error' | 'cancelled' = 'completed';
    let finalCostUsd: number | null = null;
    // Time spent paused or at the error prompt; not part of the run's duration
    let waitingMs = 0;
    // What the run's Score nodes gave; none if the runner threw
    let scores: Score[] = [];

    try {
      const { stats } = await runParallel(startNodes, get().edges, engine, options);
      scores = lastScores(stats);
      finalCostUsd = stats.totalCostUsd ?? null;
      waitingMs = stats.waitingMs ?? 0;
      if ((executionControl.current as ExecutionStatus) === 'cancelled') {
        finalStatus = 'cancelled';
      } else {
        setRunStats([stats]);
        if (runnerReportedError || hasFailedNodes(stats)) finalStatus = 'error';
      }
    } catch {
      finalStatus = 'error';
    } finally {
      unsubOutputs();
      unsubError();
      cleanup();

      // Unless it was cancelled (or aborted from the error dialog) and already
      // cleaned up, this is still the active run: hand the toolbar back.
      if (activeRun?.control === executionControl) {
        activeRun = null;
        executionControl.current = 'idle';
        set({ executionStatus: 'idle', currentError: null, reviewRequest: null });
      }

      // Auto-save to history (fire-and-forget)
      const nodes = get().nodes;
      const edges = get().edges;
      const runId = crypto.randomUUID();
      const outputs = nodes
        .filter((n) => collectedOutputs.has(n.id))
        .map((n) => ({
          id: crypto.randomUUID(),
          node_id: n.id,
          node_name: (n.data as { name?: string }).name ?? n.type ?? null,
          output: collectedOutputs.get(n.id) ?? null,
        }));

      // The demo keeps no run history
      if (isDemo()) return;

      fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: runId,
          name: get().workflowName || 'Untitled',
          started_at: startedAt,
          // History shows finished - started as the duration: leave out the
          // time the run sat waiting for a person
          finished_at: Date.now() - waitingMs,
          status: finalStatus,
          total_cost: finalCostUsd,
          node_count: nodes.length,
          workflow: { nodes: withPromptsAsRun(nodes, ranWith), edges },
          outputs,
          scores,
        }),
      }).then((response) => {
        // A run the server refuses is not in History: say so, as for a request that fails
        if (!response.ok) console.error(`[auto-save] Failed to save run to history: HTTP ${response.status}`);
      }).catch((err) => {
        console.error('[auto-save] Failed to save run to history:', err);
      });
    }
  },
}));
