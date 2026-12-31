import { describe, expect, it } from 'vitest'
import { canSaveVersion, readVersions, restoreVersion, saveVersion, versionLabel, versionState } from '@/lib/prompt-versions/versions'
import type { PromptVersion } from '@/types/agent'

const v = (number: number, prompt: string, systemPrompt?: string): PromptVersion =>
  ({ id: `id${number}`, number, prompt, systemPrompt, savedAt: number })

describe('versionState', () => {
  it('is none without a base', () => {
    expect(versionState({ prompt: 'a' })).toEqual({ kind: 'none' })
    expect(versionState({ prompt: 'a', promptVersions: [v(1, 'a')] })).toEqual({ kind: 'none' })
  })
  it('is clean when the text equals the base', () => {
    expect(versionState({ prompt: 'a', promptVersions: [v(1, 'a')], promptVersion: 1 })).toEqual({ kind: 'clean', number: 1 })
  })
  it('treats an empty system prompt as a missing one', () => {
    expect(versionState({ prompt: 'a', systemPrompt: '', promptVersions: [v(1, 'a')], promptVersion: 1 }).kind).toBe('clean')
  })
  it('is edited when prompt or system prompt differs, whitespace included', () => {
    const base = { promptVersions: [v(1, 'a', 's')], promptVersion: 1 }
    expect(versionState({ ...base, prompt: 'a ', systemPrompt: 's' })).toEqual({ kind: 'edited', number: 1 })
    expect(versionState({ ...base, prompt: 'a' }).kind).toBe('edited')
  })
  it('keeps the base when the text matches another version', () => {
    expect(versionState({ prompt: 'a', promptVersions: [v(1, 'a'), v(2, 'b')], promptVersion: 2 })).toEqual({ kind: 'edited', number: 2 })
  })
  it('is none when the base is not in the list', () => {
    expect(versionState({ prompt: 'a', promptVersions: [v(1, 'a')], promptVersion: 7 })).toEqual({ kind: 'none' })
  })
  it('uses the last entry when two share a number', () => {
    expect(versionState({ prompt: 'b', promptVersions: [v(1, 'a'), { ...v(1, 'b'), id: 'other' }], promptVersion: 1 }).kind).toBe('clean')
  })
})

describe('readVersions', () => {
  it('ignores what is not a version', () => {
    expect(readVersions({ promptVersions: 'x' as never })).toEqual([])
    expect(readVersions({ promptVersions: [v(1, 'a'), null, { number: 2 }, { id: 'x', number: 0, prompt: '' }] as never })).toEqual([v(1, 'a')])
  })
})

describe('readVersions with wrongly typed optional fields', () => {
  it('ignores a version whose system prompt or note is not text', () => {
    const versions = [v(1, 'a'), { ...v(2, 'b'), systemPrompt: 5 }, { ...v(3, 'c'), note: {} }, { ...v(4, 'd'), savedAt: 'x' }]
    expect(readVersions({ promptVersions: versions as never }).map((version) => version.number)).toEqual([1])
  })
})

describe('versionLabel', () => {
  it('names the state', () => {
    expect(versionLabel({ kind: 'none' })).toBeNull()
    expect(versionLabel({ kind: 'clean', number: 3 })).toBe('v3')
    expect(versionLabel({ kind: 'edited', number: 3 })).toBe('v3, edited')
  })
})

describe('saveVersion', () => {
  it('saves v1 and makes it the base', () => {
    expect(saveVersion({ prompt: 'a', systemPrompt: '' }, { id: 'x', now: 5, note: '  first try ' })).toEqual({
      promptVersions: [{ id: 'x', number: 1, prompt: 'a', savedAt: 5, note: 'first try' }],
      promptVersion: 1,
    })
  })
  it('numbers one past the highest, whatever the base', () => {
    const patch = saveVersion({ prompt: 'c', promptVersions: [v(1, 'a'), v(4, 'b')], promptVersion: 1 }, { id: 'x', now: 5 })
    expect(patch?.promptVersion).toBe(5)
    expect(patch?.promptVersions?.map((p) => p.number)).toEqual([1, 4, 5])
  })
  it('saves nothing when clean or when there is no text', () => {
    expect(saveVersion({ prompt: 'a', promptVersions: [v(1, 'a')], promptVersion: 1 }, { id: 'x', now: 5 })).toBeNull()
    expect(saveVersion({ prompt: '', systemPrompt: '' }, { id: 'x', now: 5 })).toBeNull()
    expect(canSaveVersion({ prompt: '' })).toBe(false)
  })
  it('saves again text that matches an older version, when edited', () => {
    expect(canSaveVersion({ prompt: 'a', promptVersions: [v(1, 'a'), v(2, 'b')], promptVersion: 2 })).toBe(true)
  })
})

describe('restoreVersion', () => {
  it('puts the text back and moves the base', () => {
    const data = { prompt: 'c', systemPrompt: 's', promptVersions: [v(1, 'a'), v(2, 'b', 't')], promptVersion: 2 }
    expect(restoreVersion(data, 'id1')).toEqual({ prompt: 'a', systemPrompt: undefined, promptVersion: 1 })
    expect(restoreVersion(data, 'id2')).toEqual({ prompt: 'b', systemPrompt: 't', promptVersion: 2 })
    expect(restoreVersion(data, 'nope')).toBeNull()
  })
})

describe('readVersions with ids the dialog cannot key on', () => {
  it('keeps the first of two versions with one id', () => {
    const twin = { ...v(2, 'b'), id: 'id1' }
    expect(readVersions({ promptVersions: [v(1, 'a'), twin, v(3, 'c')] }).map((x) => x.number)).toEqual([1, 3])
  })
  it('ignores a version whose id is the key of the unsaved text', () => {
    expect(readVersions({ promptVersions: [{ ...v(1, 'a'), id: 'current' }, v(2, 'b')] }).map((x) => x.number)).toEqual([2])
  })
})
