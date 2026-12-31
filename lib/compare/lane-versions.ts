/** What a saved compare of two prompt versions compared, for the History drawer */

import { diffEntries, type PromptDiff } from '@/lib/prompt-versions/entries'
import type { CompareLane, LaneVersion } from '@/types/compare-run'

export interface LaneSide {
  /** "v2" or "v2, edited": the lane's display name */
  label: string
  version: LaneVersion
}

export interface LaneVersions {
  agentName: string
  /** The lower lane */
  left: LaneSide
  right: LaneSide
  diff: PromptDiff
}

/** Not null only for two lanes that each ran a version of one agent's prompt */
export function laneVersions(lanes: CompareLane[]): LaneVersions | null {
  if (lanes.length !== 2) return null
  const [left, right] = [...lanes].sort((a, b) => a.index - b.index).map((lane): LaneSide | null =>
    (lane.version ? { label: lane.displayName, version: lane.version } : null))
  if (!left || !right || left.version.agentId !== right.version.agentId) return null
  const text = ({ version }: LaneSide) => ({ prompt: version.prompt, systemPrompt: version.systemPrompt ?? '' })
  return { agentName: right.version.agentName || 'Agent', left, right, diff: diffEntries(text(left), text(right)) }
}
