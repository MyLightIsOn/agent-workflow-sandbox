import { MarkerType } from '@xyflow/react'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'

export interface WorkflowJSON {
  nodes: TypedNode[]
  edges: Edge[]
  /** Workflow name, when the file carries one */
  name?: string
}

/** Node data fields that describe the last run rather than the workflow itself */
const RUN_STATE_FIELDS = [
  'executionState',
  'executionError',
  'executedRoute', // router
  'executedExit', // loop
  'exitReason', // loop
  'empty', // result
  'lastResult', // tool
  'lastDecision', // human review
  'chunks', // chunker: the pieces of the last run's input
  'lastScore', // score
  'scoreError', // score: why the judge gave no score
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Removes everything a run leaves behind — execution states, the route a router
 * took, loop counters, branch highlighting — so a saved workflow opens clean.
 */
export function stripRunState(workflow: { nodes: TypedNode[]; edges: Edge[] }): { nodes: TypedNode[]; edges: Edge[] } {
  const nodes = workflow.nodes.map((node) => {
    const data = { ...(node.data as Record<string, unknown>) }
    for (const field of RUN_STATE_FIELDS) delete data[field]
    if (node.type === 'loop') data.currentIteration = 0
    if (node.type === 'result') data.preview = ''
    // Two settings a run also writes to: the keys a Memory node stored, the decisions reviewers took
    if (node.type === 'memory' && data.mode !== 'read') data.keys = []
    if (node.type === 'human-review' && isRecord(data.multiReview) && 'decisions' in data.multiReview) {
      const { decisions: _decisions, ...settings } = data.multiReview
      data.multiReview = settings
    }
    // React Flow bookkeeping that should not travel with the file
    const { selected: _selected, dragging: _dragging, measured: _measured, ...rest } = node as TypedNode & { selected?: boolean; dragging?: boolean; measured?: unknown }
    return { ...rest, data } as TypedNode
  })

  const edges = workflow.edges.map((edge) => {
    const { style: _style, animated: _animated, selected: _selected, ...rest } = edge
    return rest as Edge
  })

  return { nodes, edges }
}

/**
 * A graph from the undo history, ready to go back on the canvas: the snapshot's
 * nodes and edges, with what the last run left on the canvas (and React Flow's
 * selection and measurements) kept for every item that is still there.
 */
export function withRunStateFrom(
  snapshot: { nodes: TypedNode[]; edges: Edge[] },
  current: { nodes: TypedNode[]; edges: Edge[] },
): { nodes: TypedNode[]; edges: Edge[] } {
  const clean = stripRunState(snapshot)
  const currentNodes = new Map(current.nodes.map((node) => [node.id, node]))
  const currentEdges = new Map(current.edges.map((edge) => [edge.id, edge]))

  const nodes = clean.nodes.map((node) => {
    const now = currentNodes.get(node.id) as (TypedNode & { selected?: boolean; measured?: unknown }) | undefined
    if (!now) return node
    const from = now.data as Record<string, unknown>
    const data = { ...(node.data as Record<string, unknown>) }
    for (const field of RUN_STATE_FIELDS) if (field in from) data[field] = from[field]
    if (node.type === 'loop' && 'currentIteration' in from) data.currentIteration = from.currentIteration
    if (node.type === 'result' && 'preview' in from) data.preview = from.preview
    if (node.type === 'memory' && data.mode !== 'read' && from.mode !== 'read' && 'keys' in from) data.keys = from.keys
    if (node.type === 'human-review' && isRecord(data.multiReview) && isRecord(from.multiReview) && 'decisions' in from.multiReview) {
      data.multiReview = { ...data.multiReview, decisions: from.multiReview.decisions }
    }
    return {
      ...node,
      data,
      ...(now.selected !== undefined && { selected: now.selected }),
      ...(now.measured !== undefined && { measured: now.measured }),
    } as TypedNode
  })

  const edges = clean.edges.map((edge) => {
    const now = currentEdges.get(edge.id)
    if (!now) return edge
    return {
      ...edge,
      ...(now.style !== undefined && { style: now.style }),
      ...(now.animated !== undefined && { animated: now.animated }),
      ...(now.selected !== undefined && { selected: now.selected }),
    }
  })

  return { nodes, edges }
}

/** A file name that is safe on every OS, derived from the workflow name. */
export function workflowFileName(name: string | undefined): string {
  const slug = (name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug && slug !== 'untitled' ? slug : 'workflow'}.json`
}

/**
 * Parses a raw JSON string into a workflow.
 * Returns null if the JSON is invalid or missing required fields.
 */
export function parseWorkflowJSON(text: string): WorkflowJSON | null {
  try {
    const parsed = JSON.parse(text) as { nodes?: unknown; edges?: unknown; name?: unknown }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    if (parsed.nodes !== undefined && !Array.isArray(parsed.nodes)) return null

    const isNode = (n: unknown): n is TypedNode =>
      !!n && typeof n === 'object' && typeof (n as { id?: unknown }).id === 'string'
    const isEdge = (e: unknown): e is Edge =>
      !!e && typeof e === 'object' &&
      typeof (e as { source?: unknown }).source === 'string' &&
      typeof (e as { target?: unknown }).target === 'string'

    const rawNodes = Array.isArray(parsed.nodes) ? parsed.nodes.filter(isNode) : []
    const rawEdges = Array.isArray(parsed.edges) ? parsed.edges.filter(isEdge) : []

    const { nodes, edges } = stripRunState({
      nodes: rawNodes.map((n) => ({
        ...n,
        position: n.position ?? { x: 0, y: 0 },
        data: n.data ?? {},
      })) as TypedNode[],
      edges: rawEdges.map((ed, i) => ({
        ...ed,
        id: ed.id ?? `edge-${i}-${ed.source}-${ed.target}`,
        markerEnd: { type: MarkerType.ArrowClosed },
      })),
    })

    const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined
    return name ? { nodes, edges, name } : { nodes, edges }
  } catch {
    return null
  }
}
