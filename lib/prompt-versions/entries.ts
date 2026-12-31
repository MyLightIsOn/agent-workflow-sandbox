/** What the prompt version dialog lists and compares */

import { wordDiff, type WordDiffResult } from '@/lib/diff/word-diff'
import type { AgentData } from '@/types/agent'
import { CURRENT, lastWithNumber, readVersions, versionLabel, versionState } from './versions'

export { CURRENT }

export interface VersionEntry {
  /** A version's id, or CURRENT */
  key: string
  label: string
  prompt: string
  /** Empty when there is none */
  systemPrompt: string
  savedAt?: number
  note?: string
  /** This is the text in the fields */
  isCurrent: boolean
  /** For unsaved text: the key of the version it was edited from */
  basedOn?: string
}

/** Newest first. Unsaved text heads the list, when there are versions to set it against */
export function versionEntries(data: Partial<AgentData>): VersionEntry[] {
  const versions = readVersions(data)
  if (versions.length === 0) return []
  const state = versionState(data)
  const base = state.kind === 'none' ? undefined : lastWithNumber(versions, state.number)
  const clean = state.kind === 'clean'

  const entries = [...versions].reverse().map((version): VersionEntry => ({
    key: version.id,
    label: `v${version.number}`,
    prompt: version.prompt,
    systemPrompt: version.systemPrompt ?? '',
    savedAt: version.savedAt,
    note: version.note,
    isCurrent: clean && version === base,
  }))
  if (clean) return entries

  const label = versionLabel(state)
  return [{
    key: CURRENT,
    label: label ? `Current (${label})` : 'Current',
    prompt: data.prompt ?? '',
    systemPrompt: data.systemPrompt ?? '',
    isCurrent: true,
    basedOn: base?.id,
  }, ...entries]
}

/**
 * What an entry is compared with unless another is picked: the one before it, and nothing for the oldest.
 * Unsaved text is compared with the version it was edited from
 */
export function defaultCompareKey(entries: VersionEntry[], key: string): string | null {
  const index = entries.findIndex((entry) => entry.key === key)
  if (index === -1) return null
  return entries[index].basedOn ?? entries[index + 1]?.key ?? null
}

/** What the dialog shows for a pick. A pick stops counting when its entry is gone (unsaved text after a restore) */
export function resolvePick(
  entries: VersionEntry[],
  picked: { selected: string; compare: string | null } | null,
): { selected?: VersionEntry; compared?: VersionEntry } {
  const find = (key: string | null | undefined) => entries.find((entry) => entry.key === key)
  const pickedEntry = find(picked?.selected)
  const selected = pickedEntry ?? entries[0]
  if (!selected) return {}
  const compareKey = pickedEntry && picked ? picked.compare : defaultCompareKey(entries, selected.key)
  return { selected, compared: compareKey === selected.key ? undefined : find(compareKey) }
}

type PromptSide = Pick<VersionEntry, 'prompt' | 'systemPrompt'>

export interface PromptDiff {
  prompt: WordDiffResult
  /** Null when neither side has a system prompt */
  systemPrompt: WordDiffResult | null
}

/** `from` is the left side and `to` the right. A system prompt is '' when there is none */
export function diffEntries(from: PromptSide, to: PromptSide): PromptDiff {
  return {
    prompt: wordDiff(from.prompt, to.prompt),
    systemPrompt: from.systemPrompt || to.systemPrompt ? wordDiff(from.systemPrompt, to.systemPrompt) : null,
  }
}
