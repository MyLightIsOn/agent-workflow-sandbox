/** Which prompt version each agent of a saved run used, read from the workflow saved with the run */

import type { AgentData } from '@/types/agent'
import { versionLabel, versionState } from './versions'

export interface RunVersion {
  nodeId: string
  name: string
  /** "v3" or "v3, edited" */
  label: string
}

/** One per agent whose prompt was based on a version, in node order. None for a run from before versions, or one that cannot be read */
export function runVersions(workflow: string): RunVersion[] {
  let nodes: unknown
  try {
    nodes = JSON.parse(workflow)?.nodes
  } catch {
    return []
  }
  if (!Array.isArray(nodes)) return []

  const found: RunVersion[] = []
  for (const node of nodes as Array<{ id?: unknown; type?: unknown; data?: unknown } | null>) {
    if (node?.type !== 'agent' || typeof node.id !== 'string') continue
    if (typeof node.data !== 'object' || node.data === null) continue
    const data = node.data as Partial<AgentData>
    const label = versionLabel(versionState(data))
    if (label) found.push({ nodeId: node.id, name: typeof data.name === 'string' && data.name ? data.name : 'Agent', label })
  }
  return found
}
