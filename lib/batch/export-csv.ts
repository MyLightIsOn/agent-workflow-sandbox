import { toCsv } from './csv'
import { scoreCell, scoreReason } from './score-columns'
import type { ResultColumn, RowResult } from './types'

/** Repeats get ` (2)`, ` (3)`, so every column can be told apart */
function distinct(headers: string[]): string[] {
  const used = new Set<string>()
  return headers.map((header) => {
    let name = header
    for (let n = 2; used.has(name); n++) name = `${header} (${n})`
    used.add(name)
    return name
  })
}

/** `scoreColumns` adds a score and a reason per Score node, after the results */
export function batchToCsv(columns: string[], resultColumns: ResultColumn[], rows: RowResult[], scoreColumns: ResultColumn[] = []): string {
  const isMock = (nodeId: string) => rows.some((row) => row.scores?.some((score) => score.nodeId === nodeId && score.mock))
  const headers = distinct([
    ...columns, 'status', ...resultColumns.map((c) => c.name),
    // A mock judge calls no model: its column says so, as the table's header does
    ...scoreColumns.flatMap((c) => [`${c.name} score${isMock(c.nodeId) ? ' (mock)' : ''}`, `${c.name} reason`]),
    'latency_ms', 'prompt_tokens', 'completion_tokens', 'cost_usd', 'error',
  ])
  return toCsv([
    headers,
    ...rows.map((row) => [
      ...columns.map((_, i) => row.inputs[i] ?? ''),
      row.status,
      ...resultColumns.map((c) => row.results[c.nodeId] ?? ''),
      ...scoreColumns.flatMap((c) => [scoreCell(row, c.nodeId), scoreReason(row, c.nodeId)]),
      String(row.latencyMs),
      String(row.promptTokens),
      String(row.completionTokens),
      String(row.costUsd),
      row.error ?? '',
    ]),
  ])
}

export function downloadBatchCsv(name: string, columns: string[], resultColumns: ResultColumn[], rows: RowResult[], scoreColumns: ResultColumn[] = []): void {
  // The byte-order mark makes Excel read it as UTF-8
  const blob = new Blob(['\uFEFF', batchToCsv(columns, resultColumns, rows, scoreColumns)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'batch'}-results.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}
