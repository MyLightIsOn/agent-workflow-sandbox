import { describe, expect, it } from 'vitest'
import { CURRENT, defaultCompareKey, diffEntries, resolvePick, versionEntries } from '@/lib/prompt-versions/entries'
import type { PromptVersion } from '@/types/agent'

const v = (number: number, prompt: string, extra: Partial<PromptVersion> = {}): PromptVersion =>
  ({ id: `id${number}`, number, prompt, savedAt: number * 10, ...extra })

describe('versionEntries', () => {
  it('is empty without versions', () => {
    expect(versionEntries({ prompt: 'a' })).toEqual([])
  })
  it('lists newest first and marks the clean base as current', () => {
    const entries = versionEntries({ prompt: 'b', promptVersions: [v(1, 'a', { note: 'first' }), v(2, 'b')], promptVersion: 2 })
    expect(entries.map((e) => [e.key, e.label, e.isCurrent])).toEqual([['id2', 'v2', true], ['id1', 'v1', false]])
    expect(entries[1]).toMatchObject({ note: 'first', savedAt: 10, systemPrompt: '' })
  })
  it('heads the list with the unsaved text when edited', () => {
    const entries = versionEntries({ prompt: 'c', systemPrompt: 's', promptVersions: [v(1, 'a'), v(2, 'b')], promptVersion: 2 })
    expect(entries[0]).toMatchObject({ key: CURRENT, label: 'Current (v2, edited)', prompt: 'c', systemPrompt: 's', isCurrent: true })
    expect(entries.slice(1).every((e) => !e.isCurrent)).toBe(true)
  })
  it('labels unsaved text with no base as Current', () => {
    expect(versionEntries({ prompt: 'c', promptVersions: [v(1, 'a')] })[0].label).toBe('Current')
  })
})

describe('defaultCompareKey', () => {
  it('is the next older entry, and none for the oldest', () => {
    const entries = versionEntries({ prompt: 'c', promptVersions: [v(1, 'a'), v(2, 'b')], promptVersion: 2 })
    expect(defaultCompareKey(entries, CURRENT)).toBe('id2')
    expect(defaultCompareKey(entries, 'id2')).toBe('id1')
    expect(defaultCompareKey(entries, 'id1')).toBeNull()
    expect(defaultCompareKey(entries, 'missing')).toBeNull()
  })
  it('sets unsaved text against the version it is based on, not the newest', () => {
    const entries = versionEntries({ prompt: 'a2', promptVersions: [v(1, 'a'), v(2, 'b'), v(3, 'c')], promptVersion: 1 })
    expect(entries[0].label).toBe('Current (v1, edited)')
    expect(defaultCompareKey(entries, CURRENT)).toBe('id1')
  })
  it('sets unsaved text with no base against the newest', () => {
    const entries = versionEntries({ prompt: 'x', promptVersions: [v(1, 'a'), v(2, 'b')] })
    expect(defaultCompareKey(entries, CURRENT)).toBe('id2')
  })
})

describe('resolvePick', () => {
  const entries = versionEntries({ prompt: 'c', promptVersions: [v(1, 'a'), v(2, 'b'), v(3, 'c')], promptVersion: 3 })
  const keys = (view: ReturnType<typeof resolvePick>) => [view.selected?.key, view.compared?.key]

  it('opens on the newest entry against the one before it', () => {
    expect(keys(resolvePick(entries, null))).toEqual(['id3', 'id2'])
  })
  it('shows what was picked', () => {
    expect(keys(resolvePick(entries, { selected: 'id3', compare: 'id1' }))).toEqual(['id3', 'id1'])
    expect(keys(resolvePick(entries, { selected: 'id2', compare: null }))).toEqual(['id2', undefined])
  })
  it('falls back to the default when the picked entry is gone', () => {
    expect(keys(resolvePick(entries, { selected: CURRENT, compare: 'id1' }))).toEqual(['id3', 'id2'])
  })
  it('compares with nothing when the other side is gone or is the entry itself', () => {
    expect(keys(resolvePick(entries, { selected: 'id2', compare: 'gone' }))).toEqual(['id2', undefined])
    expect(keys(resolvePick(entries, { selected: 'id2', compare: 'id2' }))).toEqual(['id2', undefined])
  })
  it('selects nothing in an empty list', () => {
    expect(resolvePick([], null)).toEqual({})
  })
})

describe('diffEntries', () => {
  it('diffs the prompt, and the system prompt only when either has one', () => {
    const [to, from] = versionEntries({ prompt: 'five bullet points', systemPrompt: 'Be brief.', promptVersions: [v(1, 'three bullet points'), v(2, 'five bullet points', { systemPrompt: 'Be brief.' })], promptVersion: 2 })
    const diff = diffEntries(from, to)
    expect(diff.prompt.left.find((t) => t.type === 'left-only')?.text).toBe('three')
    expect(diff.prompt.right.find((t) => t.type === 'right-only')?.text).toBe('five')
    expect(diff.systemPrompt).not.toBeNull()
    expect(diffEntries(from, from).systemPrompt).toBeNull()
  })
})
