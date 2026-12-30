/** A rough upper figure for what a batch will cost, worked out before it runs */

import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import '@/lib/providers'
import { JUDGE_MAX_TOKENS } from '@/lib/execution/judge'
import { SCORE_JUDGE_MAX_TOKENS } from '@/lib/score/judge'
import { formatModel, parseModel } from '@/lib/providers/model-id'
import { hasKnownPrice } from '@/lib/providers/model-lookup'
import { getProvider } from '@/lib/providers/registry'
import { applyRow } from './columns'
import type { ColumnMapping, Dataset, RowResult } from './types'

/** For an agent with no limit of its own: what Anthropic is then allowed to write. Some providers set no limit */
export const DEFAULT_OUTPUT_TOKENS = 4096
const CHARS_PER_TOKEN = 4

type Data = Record<string, unknown>

const tokens = (text: unknown) => (typeof text === 'string' ? Math.ceil(text.length / CHARS_PER_TOKEN) : 0)

/**
 * Each loop's body, and how many times each node can run: the product of the
 * limits of the loops whose body holds it
 */
function loops(nodes: TypedNode[], edges: Edge[]) {
  const times = new Map<string, number>()
  const bodies = new Map<string, Set<string>>()
  for (const loop of nodes.filter((n) => n.type === 'loop')) {
    const limit = ((loop.data as Data).maxIterations as number) || 10
    const body = new Set<string>()
    const queue = edges.filter((e) => e.source === loop.id && e.sourceHandle === 'continue').map((e) => e.target)
    while (queue.length > 0) {
      const id = queue.pop()!
      if (id === loop.id || body.has(id)) continue
      body.add(id)
      queue.push(...edges.filter((e) => e.source === id).map((e) => e.target))
    }
    body.forEach((id) => times.set(id, (times.get(id) ?? 1) * limit))
    bodies.set(loop.id, body)
  }
  return { times, bodies }
}

export function estimateBatch(nodes: TypedNode[], edges: Edge[], dataset: Dataset, mapping: ColumnMapping[]) {
  const unpriced = new Set<string>()
  const { times, bodies } = loops(nodes, edges)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  let usd = 0
  let assumedOutput = false

  const call = (model: string, input: number, output: number, count: number) => {
    const parsed = parseModel(model)
    if (!parsed || !hasKnownPrice(model)) {
      unpriced.add(model)
      return
    }
    const usage = { inputTokens: input, outputTokens: output, totalTokens: input + output }
    // A free provider lists no prices to calculate from
    const provider = getProvider(parsed.provider)!
    if (provider.pricing !== 'free') usd += count * provider.calculateCost(parsed.id, usage)
  }

  for (const cells of dataset.rows) {
    const rowNodes = new Map(applyRow(nodes, mapping, cells).map((n) => [n.id, n]))
    const sizes = new Map<string, number>()

    const sumFrom = (incoming: Edge[]) => incoming.reduce((sum, e) => sum + outputSize(e.source), 0)

    // A loop is given its input or, after a pass, what its body returned: never both
    const inputSize = (id: string): number => {
      const incoming = edges.filter((e) => e.target === id && byId.has(e.source))
      const body = bodies.get(id)
      if (!body) return sumFrom(incoming)
      const forward = sumFrom(incoming.filter((e) => !body.has(e.source)))
      // What the body is given while working out what it returns
      sizes.set(id, forward)
      return Math.max(forward, sumFrom(incoming.filter((e) => body.has(e.source))))
    }

    const outputSize = (id: string): number => {
      const known = sizes.get(id)
      if (known !== undefined) return known
      // A cycle that is not a loop must not recurse for ever
      sizes.set(id, 0)
      const node = rowNodes.get(id)!
      const data = node.data as Data
      const size =
        node.type === 'agent' ? (data.maxTokens as number | undefined) ?? DEFAULT_OUTPUT_TOKENS
        : node.type === 'prompt' ? tokens(data.text)
        : node.type === 'document' ? tokens(data.content)
        : node.type === 'tool' ? 0
        : inputSize(id)
      sizes.set(id, size)
      return size
    }

    for (const node of rowNodes.values()) {
      const data = node.data as Data
      const count = times.get(node.id) ?? 1

      if (node.type === 'agent' && data.mode === 'live') {
        const input = tokens(data.prompt) + tokens(data.systemPrompt) + inputSize(node.id)
        assumedOutput ||= data.maxTokens === undefined
        call(String(data.model), input, outputSize(node.id), count)
      }

      if (node.type === 'router' && data.strategy === 'llm-judge' && data.judgeMode !== 'mock') {
        const routes = (data.routes as Array<{ condition?: { type?: string; model?: string; judgePrompt?: string } }>) ?? []
        for (const { condition } of routes) {
          if (condition?.type !== 'llm-judge') continue
          const model = condition.model || (data.judgeModel as string)
          call(String(model), tokens(condition.judgePrompt) + inputSize(node.id), JUDGE_MAX_TOKENS, count)
        }
      }

      if (node.type === 'score' && data.mode === 'judge') {
        const judge = data.judge as { mode?: string; model?: string; rubric?: string } | undefined
        // Unset is mock, as the executor has it
        if (judge?.mode === 'live' && judge.model) {
          call(judge.model, tokens(judge.rubric) + inputSize(node.id), SCORE_JUDGE_MAX_TOKENS, count)
        }
      }

      if (node.type === 'loop') {
        const judge = data.breakCondition as { type?: string; mode?: string; provider?: string; model?: string; prompt?: string } | undefined
        if (judge?.type === 'llm-judge' && judge.mode !== 'mock' && judge.provider && judge.model) {
          const limit = (data.maxIterations as number) || 10
          call(formatModel(judge.provider, judge.model), tokens(judge.prompt) + inputSize(node.id), JUDGE_MAX_TOKENS, limit * count)
        }
      }
    }
  }

  return { usd, assumedOutput, unpriced: [...unpriced], uncountedTools: nodes.some((n) => n.type === 'tool') }
}

/** The whole batch at the mean cost of the rows finished so far */
export function projectCost(rows: RowResult[], total: number): number | null {
  const finished = rows.filter((r) => r.status === 'done' || r.status === 'needs-review' || r.status === 'error')
  if (finished.length === 0) return null
  return (finished.reduce((sum, r) => sum + r.costUsd, 0) / finished.length) * total
}

/** The cost line above the table: a projection while rows run, then what was spent */
export function costSummary(rows: RowResult[], running: boolean) {
  const usd = running ? projectCost(rows, rows.length) : rows.reduce((sum, r) => sum + r.costUsd, 0)
  if (!usd) return null
  return { label: running ? 'Projected total' : 'Total', usd }
}
