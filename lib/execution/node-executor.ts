import type { ExecutionEventEmitter } from './events';
import type { MemoryManager } from './memory-manager';
import type { AuditLog } from './audit-log';
import type { MockPacing } from './mock-pacing';

export type ExecutionStatus = 'idle' | 'running' | 'paused' | 'cancelled';

export type ReviewDecisionResult = {
  decision: 'approved' | 'rejected';
  editedContent?: string;
};

/**
 * Per-invocation options for runParallel.
 * Intended for compare-mode runs where all agent nodes should use a single provider override.
 * Non-agent nodes (prompt, document, chunker, result, tool, loop) are unaffected by these options.
 */
export interface RunOptions {
  /**
   * When set, all agent nodes use this model string instead of their configured agentData.model.
   * Format: "provider/model-id" (e.g. "anthropic/claude-sonnet-4-6").
   * Must be a non-empty string with a "/" separator or an error will be thrown.
   */
  providerOverride?: string;
}

export interface NodeExecutionInput {
  nodeId: string;
  nodeType: string;
  nodeData: Record<string, unknown>;
  inputs: string[];  // outputs from upstream nodes
  context: ExecutorContext;
}

export interface ExecutorContext {
  workflowMemory: MemoryManager;
  /** The run's global memory; the page-wide one when unset */
  globalMemory?: MemoryManager;
  /** How long mock work takes in this run; the page's setting when unset */
  pacing?: MockPacing;
  auditLog: AuditLog;
  emitter: ExecutionEventEmitter;
  executionControl: { current: ExecutionStatus };
  loopIterations: Record<string, number>;
  loopExited: Record<string, boolean>;
  /** How many mock replies each agent has given in this run (picks the next scripted reply) */
  mockCalls?: Record<string, number>;
  options?: RunOptions;
  reviewDecision?: { current: ReviewDecisionResult | null };
  /** Aborted when the run is cancelled; pass it to anything that can be interrupted */
  signal?: AbortSignal;
}

export interface NodeExecutionResult {
  output: string;
  dataPatch?: Record<string, unknown>;  // updates to apply to node data
}

export interface NodeExecutor {
  type: string;  // matches node.type in the graph
  execute(input: NodeExecutionInput): Promise<NodeExecutionResult>;
}

const executors = new Map<string, NodeExecutor>();

export function registerNodeExecutor(executor: NodeExecutor): void {
  executors.set(executor.type, executor);
}

export function getNodeExecutor(type: string): NodeExecutor | undefined {
  return executors.get(type);
}

export function getAllNodeExecutors(): NodeExecutor[] {
  return Array.from(executors.values());
}

export function clearAllExecutors(): void {
  executors.clear();
}
