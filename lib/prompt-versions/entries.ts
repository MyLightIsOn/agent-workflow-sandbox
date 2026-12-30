/** What the prompt version dialog lists and compares */

import { wordDiff, type WordDiffResult } from '@/lib/diff/word-diff'
import type { AgentData } from '@/types/agent'
import { readVersions, versionLabel, versionState } from './versions'

/** Key of the entry for text in the fields that is not saved as a version */
export const CURRENT = 'current'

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
}

/** Newest first. Unsaved text heads the list, when there are versions to set it against */
export function versionEntries(data: Partial<AgentData>): VersionEntry[] {
  const versions = readVersions(data)
  if (versions.length === 0) return []
  const state = versionState(data)
  const base = state.kind === 'clean' ? versions.findLast((version) => version.number === state.number) : undefined

  const entries = versions.toReversed().map((version): VersionEntry => ({
    key: version.id,
    label: `v${version.number}`,
    prompt: version.prompt,
    systemPrompt: version.systemPrompt ?? '',
    savedAt: version.savedAt,
    note: version.note,
    isCurrent: version === base,
  }))
  if (state.kind === 'clean') return entries

  const label = versionLabel(state)
  return [{
    key: CURRENT,
    label: label ? `Current (${label})` : 'Current',
    prompt: data.prompt ?? '',
    systemPrompt: data.systemPrompt ?? '',
    isCurrent: true,
  }, ...entries]
}

/** What an entry is compared with unless another is picked: the one before it, and nothing for the oldest */
export function defaultCompareKey(entries: VersionEntry[], key: string): string | null {
  const index = entries.findIndex((entry) => entry.key === key)
  return index === -1 ? null : entries[index + 1]?.key ?? null
}

export interface PromptDiff {
  prompt: WordDiffResult
  /** Null when neither side has a system prompt */
  systemPrompt: WordDiffResult | null
}

/** `from` is the left side and `to` the right */
export function diffEntries(from: VersionEntry, to: VersionEntry): PromptDiff {
  return {
    prompt: wordDiff(from.prompt, to.prompt),
    systemPrompt: from.systemPrompt || to.systemPrompt ? wordDiff(from.systemPrompt, to.systemPrompt) : null,
  }
}
