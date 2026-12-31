/**
 * The prompt each agent of a single run executed with. The run saves its nodes as they are
 * at the end, and a prompt can be edited meanwhile: these fields are saved as they ran
 */

import type { TypedNode } from '@/types'
import type { AgentData } from '@/types/agent'

export type RanWith = Pick<AgentData, 'prompt' | 'systemPrompt' | 'promptVersions' | 'promptVersion'>

/** The prompt and version fields of an agent node, and nothing for any other node */
export function promptFieldsOf(node: TypedNode): RanWith | null {
  if (node.type !== 'agent') return null
  const { prompt, systemPrompt, promptVersions, promptVersion } = node.data as AgentData
  return { prompt, systemPrompt, promptVersions, promptVersion }
}

export function promptFieldsByNode(nodes: TypedNode[]): Map<string, RanWith> {
  const fields = new Map<string, RanWith>()
  for (const node of nodes) {
    const found = promptFieldsOf(node)
    if (found) fields.set(node.id, found)
  }
  return fields
}

/** `nodes` with each agent's prompt and version fields as in `ranWith`. An agent added during the run is left as it is */
export function withPromptsAsRun(nodes: TypedNode[], ranWith: Map<string, RanWith>): TypedNode[] {
  return nodes.map((node) => {
    const fields = node.type === 'agent' ? ranWith.get(node.id) : undefined
    return fields ? ({ ...node, data: { ...node.data, ...fields } } as TypedNode) : node
  })
}
