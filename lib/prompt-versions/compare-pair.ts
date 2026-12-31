/** Two wordings of one agent's prompt, to run side by side: which they are, and the graph each lane runs */

import type { TypedNode } from '@/types'
import type { AgentData } from '@/types/agent'
import type { LaneVersion } from '@/types/compare-run'
import { CURRENT, readVersions, sameText, versionLabel, versionState } from './versions'

/** Held as references and read when a run starts: `sides` are version ids, or CURRENT for the text in the fields */
export interface VersionPair {
  agentId: string
  sides: [string, string]
}

export interface PairSide {
  /** "v2", "v2, edited" or "Unsaved" */
  label: string
  version: LaneVersion
}

export interface ResolvedPair {
  agentId: string
  agentName: string
  /** The agent's own model: no lane overrides it */
  model: string
  /** The agent answers with its canned reply, so both lanes get the same one */
  mock: boolean
  /** Both sides hold the same text: a run would be the same workflow twice */
  same: boolean
  sides: [PairSide, PairSide]
}

function side(agentId: string, agentName: string, data: Partial<AgentData>, key: string): PairSide | null {
  const text = (prompt: string | undefined, systemPrompt: string | undefined) =>
    ({ prompt: prompt ?? '', ...(systemPrompt ? { systemPrompt } : {}) })

  if (key === CURRENT) {
    const state = versionState(data)
    // Saved or typed back: the fields are a version, not unsaved text
    if (state.kind === 'clean') return null
    return {
      label: versionLabel(state) ?? 'Unsaved',
      version: {
        agentId, agentName,
        ...(state.kind === 'edited' ? { number: state.number } : {}),
        edited: true,
        ...text(data.prompt, data.systemPrompt),
      },
    }
  }
  const version = readVersions(data).find((candidate) => candidate.id === key)
  if (!version) return null
  return {
    label: `v${version.number}`,
    version: { agentId, agentName, number: version.number, versionId: version.id, edited: false, ...text(version.prompt, version.systemPrompt) },
  }
}

/** The pair as the nodes have it now, or null when it no longer stands: the agent or a version is gone, or both sides are one entry */
export function resolvePair(nodes: TypedNode[], pair: VersionPair | null): ResolvedPair | null {
  if (!pair || pair.sides[0] === pair.sides[1]) return null
  const node = nodes.find((candidate) => candidate.id === pair.agentId)
  if (!node || node.type !== 'agent') return null
  const data = node.data as Partial<AgentData>
  const agentName = data.name || 'Agent'
  const left = side(node.id, agentName, data, pair.sides[0])
  const right = side(node.id, agentName, data, pair.sides[1])
  if (!left || !right) return null
  return {
    agentId: node.id,
    agentName,
    model: data.model ?? '',
    mock: (data.mode ?? 'mock') === 'mock',
    same: sameText(left.version, right.version),
    sides: [left, right],
  }
}

/** The pair "Run side by side" starts from two entries of the version dialog, the one compared with on the left as in the diff. Null when there is nothing to compare */
export function sideBySidePair(
  agentId: string,
  compared: { key: string; prompt: string; systemPrompt: string } | null | undefined,
  selected: { key: string; prompt: string; systemPrompt: string },
): VersionPair | null {
  if (!compared || sameText(compared, selected)) return null
  return { agentId, sides: [compared.key, selected.key] }
}

export function pairSentence(pair: ResolvedPair): string {
  return `Comparing ${pair.sides[0].label} and ${pair.sides[1].label} of ${pair.agentName}`
}

/** The graph one lane runs: the nodes, with that agent's prompt and system prompt as this side has them. Nothing else differs */
export function laneGraph(nodes: TypedNode[], { version }: PairSide): TypedNode[] {
  return nodes.map((node) => (node.id === version.agentId
    ? { ...node, data: { ...node.data, prompt: version.prompt, systemPrompt: version.systemPrompt } } as TypedNode
    : node))
}
