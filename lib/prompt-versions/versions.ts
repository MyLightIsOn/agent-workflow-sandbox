/** Saved versions of an agent's prompt: which one the fields hold, saving one, putting one back */

import type { AgentData, PromptVersion } from '@/types/agent'

type PromptFields = Pick<AgentData, 'prompt' | 'systemPrompt' | 'promptVersions' | 'promptVersion'>
type PromptText = { prompt?: string; systemPrompt?: string }

export type VersionState = { kind: 'none' } | { kind: 'clean' | 'edited'; number: number }

/** Key of the dialog's entry for text in the fields that is not saved as a version. No version may have it as its id */
export const CURRENT = 'current'

function isVersion(value: unknown): value is PromptVersion {
  if (typeof value !== 'object' || value === null) return false
  const { id, number, prompt, systemPrompt, note, savedAt } = value as Record<string, unknown>
  const textOrAbsent = (field: unknown) => field === undefined || typeof field === 'string'
  return typeof id === 'string' && id !== CURRENT && Number.isInteger(number) && (number as number) > 0 && typeof prompt === 'string'
    // The dialog diffs and shows these as they are
    && textOrAbsent(systemPrompt) && textOrAbsent(note) && typeof savedAt === 'number'
}

/** The well-formed entries of `data.promptVersions`, in order, the first of any that share an id. A file may hold anything */
export function readVersions(data: Partial<PromptFields>): PromptVersion[] {
  const versions: unknown = data.promptVersions
  if (!Array.isArray(versions)) return []
  const seen = new Set<string>()
  return versions.filter((value): value is PromptVersion => {
    if (!isVersion(value) || seen.has(value.id)) return false
    seen.add(value.id)
    return true
  })
}

/** The last version with this number. (`findLast` is missing from browsers before 2022) */
export function lastWithNumber(versions: PromptVersion[], number: number | undefined): PromptVersion | undefined {
  return versions.filter((version) => version.number === number).pop()
}

/** Whether two wordings are the same text. An empty system prompt is a missing one */
export function sameText(a: PromptText, b: PromptText): boolean {
  return (a.prompt ?? '') === (b.prompt ?? '') && (a.systemPrompt ?? '') === (b.systemPrompt ?? '')
}

/** The version the fields were saved as or restored from: the last one with that number */
function baseVersion(data: Partial<PromptFields>): PromptVersion | undefined {
  return lastWithNumber(readVersions(data), data.promptVersion)
}

export function versionState(data: Partial<PromptFields>): VersionState {
  const base = baseVersion(data)
  if (!base) return { kind: 'none' }
  return { kind: sameText(data, base) ? 'clean' : 'edited', number: base.number }
}

/** "v3", "v3, edited", or nothing when the fields are not based on a version */
export function versionLabel(state: VersionState): string | null {
  if (state.kind === 'none') return null
  return state.kind === 'clean' ? `v${state.number}` : `v${state.number}, edited`
}

/** There is text, and it is not already the version the fields are based on */
export function canSaveVersion(data: Partial<PromptFields>): boolean {
  if (sameText(data, {})) return false
  return versionState(data).kind !== 'clean'
}

/** The patch that adds the fields as a new version and bases them on it, or null when there is nothing to save */
export function saveVersion(
  data: Partial<PromptFields>,
  { id, now, note }: { id: string; now: number; note?: string },
): Pick<AgentData, 'promptVersions' | 'promptVersion'> | null {
  if (!canSaveVersion(data)) return null
  const versions = readVersions(data)
  const number = Math.max(0, ...versions.map((version) => version.number)) + 1
  const trimmed = note?.trim()
  const version: PromptVersion = {
    id,
    number,
    prompt: data.prompt ?? '',
    ...(data.systemPrompt ? { systemPrompt: data.systemPrompt } : {}),
    savedAt: now,
    ...(trimmed ? { note: trimmed } : {}),
  }
  return { promptVersions: [...versions, version], promptVersion: number }
}

/** The patch that puts a version's text back in the fields and bases them on it, or null for an unknown id */
export function restoreVersion(
  data: Partial<PromptFields>,
  id: string,
): Pick<AgentData, 'prompt' | 'systemPrompt' | 'promptVersion'> | null {
  const version = readVersions(data).find((candidate) => candidate.id === id)
  if (!version) return null
  return { prompt: version.prompt, systemPrompt: version.systemPrompt || undefined, promptVersion: version.number }
}
