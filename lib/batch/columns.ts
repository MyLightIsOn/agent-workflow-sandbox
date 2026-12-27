import type { TypedNode } from '@/types'
import { looksSemicolonSeparated, SEMICOLONS } from './csv'
import type { ColumnMapping, ResultColumn } from './types'

const nameOf = (node: TypedNode) => ((node.data as { name?: string }).name ?? '').trim()

/** Which Prompt node each column fills, and what stops the batch from starting */
export function matchColumns(columns: string[], nodes: TypedNode[]) {
  const mapping: ColumnMapping[] = []
  const ignored: string[] = []
  const problems: string[] = []
  const prompts = nodes.filter((n) => n.type === 'prompt')

  columns.forEach((column, index) => {
    const matches = prompts.filter((n) => nameOf(n) === column.trim())
    if (matches.length === 0) ignored.push(column)
    else if (matches.length > 1) problems.push(`More than one Prompt node is named "${column}". Give each its own name.`)
    else mapping.push({ column, index, nodeId: matches[0].id })
  })

  if (ignored.length === columns.length) {
    problems.push(looksSemicolonSeparated(columns) ? SEMICOLONS : 'No column matches the name of a Prompt node.')
  }
  if (!nodes.some((n) => n.type === 'result')) problems.push('Add a Result node: the batch table shows what reaches it.')

  return { mapping, ignored, problems }
}

export function resultColumns(nodes: TypedNode[]): ResultColumn[] {
  return nodes.filter((n) => n.type === 'result').map((n) => ({ nodeId: n.id, name: nameOf(n) || 'Result' }))
}

/** The graph for one row: a copy with the row's cells as the matched prompts' text */
export function applyRow(nodes: TypedNode[], mapping: ColumnMapping[], cells: string[]): TypedNode[] {
  const textById = new Map(mapping.map((m) => [m.nodeId, cells[m.index] ?? '']))
  return nodes.map((node) => {
    const text = textById.get(node.id)
    return text === undefined ? node : ({ ...node, data: { ...node.data, text } } as TypedNode)
  })
}
