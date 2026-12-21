// lib/stats/group-node-stats.ts
import type { NodeStats } from '@/types'

export interface GroupedNodeStats extends NodeStats {
  /** How many times the node ran (loop passes and retries) */
  runs: number
}

/**
 * One entry per node, in the order nodes first ran. `RunStats.nodes` has an
 * entry per execution, so a node inside a loop (or one that was retried)
 * appears several times. Latency, tokens and cost are summed; the status and
 * error message are those of the last execution.
 */
export function groupNodeStats(nodes: NodeStats[]): GroupedNodeStats[] {
  const byId = new Map<string, GroupedNodeStats>()
  for (const node of nodes) {
    const seen = byId.get(node.nodeId)
    if (!seen) {
      byId.set(node.nodeId, { ...node, runs: 1 })
      continue
    }
    seen.runs += 1
    seen.latencyMs += node.latencyMs
    seen.promptTokens += node.promptTokens
    seen.completionTokens += node.completionTokens
    seen.costUsd += node.costUsd
    seen.status = node.status
    seen.errorMessage = node.errorMessage
    seen.nodeName = node.nodeName
  }
  return Array.from(byId.values())
}
