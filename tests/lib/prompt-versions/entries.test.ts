import { describe, expect, it } from 'vitest'
import { CURRENT, defaultCompareKey, diffEntries, versionEntries } from '@/lib/prompt-versions/entries'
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
