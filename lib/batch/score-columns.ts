/** The score columns of a batch: one per Score node, after the result columns */

import type { ResultColumn, RowResult } from './types'

/** Repeats get ` (2)`, ` (3)`, so every column can be told apart */
export function distinct(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((original) => {
    let name = original
    for (let n = 2; used.has(name); n++) name = `${original} (${n})`
    used.add(name)
    return name
  })
}

/**
 * One column per Score node of the workflow, in its order, so a node no row reached still
 * has one. A node only the rows' scores name (a run file with another workflow) comes after.
 * Two nodes of one name are numbered
 */
export function scoreColumns(
  nodes: Array<{ id: string; type?: string; data?: unknown }>,
  rows: RowResult[],
): ResultColumn[] {
  const columns = new Map<string, ResultColumn>()
  for (const node of nodes) {
    if (node.type !== 'score') continue
    const name = (node.data as { name?: unknown } | undefined)?.name
    columns.set(node.id, { nodeId: node.id, name: typeof name === 'string' && name ? name : 'Score' })
  }
  for (const row of rows) {
    for (const score of row.scores ?? []) {
      if (!columns.has(score.nodeId)) columns.set(score.nodeId, { nodeId: score.nodeId, name: score.nodeName })
    }
  }
  const names = distinct([...columns.values()].map((column) => column.name))
  return [...columns.values()].map((column, i) => ({ ...column, name: names[i] }))
}

/**
 * The score columns of a batch read back from History: none when no row has a score. A batch
 * saved before scores were kept has Score nodes too, and empty columns would say its rows
 * were not scored
 */
export function savedScoreColumns(
  nodes: Array<{ id: string; type?: string; data?: unknown }>,
  rows: RowResult[],
): ResultColumn[] {
  return rows.some((row) => (row.scores?.length ?? 0) > 0) ? scoreColumns(nodes, rows) : []
}

const scoreOf = (row: RowResult, nodeId: string) => row.scores?.find((score) => score.nodeId === nodeId)

/** "Pass", "Fail" or the number; empty for a row the node did not score */
export function scoreCell(row: RowResult, nodeId: string): string {
  const score = scoreOf(row, nodeId)
  if (!score) return ''
  return score.scale === '1-5' ? String(score.value) : score.passed ? 'Pass' : 'Fail'
}

/** The reason of a row's score, or empty */
export function scoreReason(row: RowResult, nodeId: string): string {
  return scoreOf(row, nodeId)?.reason ?? ''
}

/** "Tone · 7 of 9 passed": the rows that passed among those the node scored, marked when any score is a mock judge's */
export function scoreHeader(column: ResultColumn, rows: RowResult[]): string {
  const scores = rows.map((row) => scoreOf(row, column.nodeId)).filter((score) => score !== undefined)
  if (scores.length === 0) return column.name
  const text = `${column.name} · ${scores.filter((score) => score.passed).length} of ${scores.length} passed`
  return scores.some((score) => score.mock) ? `${text} · mock` : text
}
