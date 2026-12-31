/** Turns a finished compare run into what `POST /api/runs` stores */

import type { Edge } from '@xyflow/react'
import type { CompareProvider, LaneRun } from '@/lib/execution/compare-runner'
import { stripRunState } from '@/lib/parseWorkflow'
import { lastScores } from '@/lib/score/from-stats'
import { hasFailedNodes, modelCallMode } from '@/lib/store/workflow-store'
import type { RunStats, TypedNode } from '@/types'
import type { CompareLane, LaneMode, LaneVersion } from '@/types/compare-run'
import type { CreateRunBody } from '@/types/run'

/** Message of the first node whose last attempt failed: one that succeeded on a later pass did not fail */
function firstFailure(stats: RunStats): string | undefined {
  const last = new Map(stats.nodes.map((node) => [node.nodeId, node]))
  return [...last.values()].find((node) => node.status === 'error')?.errorMessage
}

export function buildCompareSave({ id, name, startedAt, nodes, edges, providers, lanes: runs, versions }: {
  id: string
  name: string
  startedAt: number
  /** The graph as it was when the run started */
  nodes: TypedNode[]
  edges: Edge[]
  providers: CompareProvider[]
  /** One per provider, in the same order */
  lanes: LaneRun[]
  /** For a version compare: what each lane ran, in the same order */
  versions?: LaneVersion[]
}): CreateRunBody & { compare: { lanes: CompareLane[] } } {
  const agents = nodes.filter((node) => node.type === 'agent')
  // Agents and LLM judges. A judge keeps its own model in every lane, but it is still a model call
  const calls = nodes.map(modelCallMode).filter((mode) => mode !== null)
  const mode: LaneMode = !calls.includes('live') ? 'mock' : calls.includes('mock') ? 'part-mock' : 'live'

  const lanes = runs.map(({ stats, outputs, error }, index): CompareLane => {
    const scores = lastScores(stats)
    return {
    index,
    model: providers[index].model,
    displayName: providers[index].displayName,
    status: error !== undefined || hasFailedNodes(stats) ? 'error' : 'completed',
    error: error ?? firstFailure(stats),
    mode,
    latencyMs: stats.totalLatencyMs - (stats.waitingMs ?? 0),
    promptTokens: stats.promptTokens,
    completionTokens: stats.completionTokens,
    costUsd: stats.totalCostUsd,
    agentCount: agents.length,
    preferred: false,
    outputs,
    // What the lane's Score nodes gave. A judge keeps its own model in every lane
    ...(scores.length > 0 ? { scores } : {}),
    ...(versions?.[index] ? { version: versions[index] } : {}),
  }})

  return {
    id,
    name,
    started_at: startedAt,
    // The lanes ran side by side, so the run took as long as the longest of them
    finished_at: startedAt + Math.max(0, ...lanes.map((lane) => lane.latencyMs)),
    status: lanes.some((lane) => lane.status === 'error') ? 'error' : 'completed',
    total_cost: lanes.reduce((sum, lane) => sum + lane.costUsd, 0),
    node_count: nodes.length,
    workflow: stripRunState({ nodes, edges }),
    // Each lane carries its own
    outputs: [],
    compare: { lanes },
  }
}
