import { describe, expect, it } from 'vitest'
import { laneGraph, pairSentence, resolvePair, sideBySidePair } from '@/lib/prompt-versions/compare-pair'
import { CURRENT } from '@/lib/prompt-versions/versions'
import type { TypedNode } from '@/types'
import type { AgentData, PromptVersion } from '@/types/agent'

const v = (number: number, prompt: string, systemPrompt?: string): PromptVersion =>
  ({ id: `id${number}`, number, prompt, systemPrompt, savedAt: number })
const versions = [v(1, 'three points'), v(2, 'five points', 'Be brief.')]

const agent = (data: Partial<AgentData>, id = 'a'): TypedNode =>
  ({ id, type: 'agent', position: { x: 0, y: 0 }, data: { name: 'Summariser', model: 'openai/x', prompt: '', ...data } }) as TypedNode
const other: TypedNode = { id: 'p', type: 'prompt', position: { x: 0, y: 0 }, data: { name: 'In', text: 'hello' } } as TypedNode

const clean = agent({ prompt: 'five points', systemPrompt: 'Be brief.', promptVersions: versions, promptVersion: 2 })
const edited = agent({ prompt: 'seven points', promptVersions: versions, promptVersion: 2 })

describe('resolvePair', () => {
  it('resolves two saved versions', () => {
    const pair = resolvePair([other, clean], { agentId: 'a', sides: ['id1', 'id2'] })
    expect(pair).toMatchObject({ agentId: 'a', agentName: 'Summariser', model: 'openai/x', mock: true })
    expect(pair?.sides.map((side) => side.label)).toEqual(['v1', 'v2'])
    expect(pair?.sides[0].version).toEqual({ agentId: 'a', agentName: 'Summariser', number: 1, versionId: 'id1', edited: false, prompt: 'three points' })
    expect(pair?.sides[1].version).toMatchObject({ number: 2, versionId: 'id2', systemPrompt: 'Be brief.' })
  })

  it('names an agent without a name, and says when it is live', () => {
    const pair = resolvePair([agent({ name: '', mode: 'live', promptVersions: versions })], { agentId: 'a', sides: ['id1', 'id2'] })
    expect(pair).toMatchObject({ agentName: 'Agent', mock: false })
  })

  it('takes the unsaved text in the fields as a side', () => {
    const pair = resolvePair([edited], { agentId: 'a', sides: ['id2', CURRENT] })
    expect(pair?.sides[1]).toEqual({
      label: 'v2, edited',
      version: { agentId: 'a', agentName: 'Summariser', number: 2, edited: true, prompt: 'seven points' },
    })
  })

  it('labels unsaved text with no base as Unsaved, with no number', () => {
    const pair = resolvePair([agent({ prompt: 'x', promptVersions: versions })], { agentId: 'a', sides: ['id1', CURRENT] })
    expect(pair?.sides[1].label).toBe('Unsaved')
    expect(pair?.sides[1].version).toEqual({ agentId: 'a', agentName: 'Summariser', edited: true, prompt: 'x' })
  })

  it('is null when the pair no longer stands', () => {
    expect(resolvePair([clean], null)).toBeNull()
    expect(resolvePair([other], { agentId: 'a', sides: ['id1', 'id2'] })).toBeNull()
    expect(resolvePair([other], { agentId: 'p', sides: ['id1', 'id2'] })).toBeNull()
    expect(resolvePair([clean], { agentId: 'a', sides: ['id1', 'gone'] })).toBeNull()
    expect(resolvePair([clean], { agentId: 'a', sides: ['id1', 'id1'] })).toBeNull()
    // The edit was saved or typed back: both sides would be one text
    expect(resolvePair([clean], { agentId: 'a', sides: ['id2', CURRENT] })).toBeNull()
  })
})

describe('pairSentence', () => {
  it('names both sides and the agent', () => {
    expect(pairSentence(resolvePair([edited], { agentId: 'a', sides: ['id1', CURRENT] })!)).toBe('Comparing v1 and v2, edited of Summariser')
  })
})

describe('laneGraph', () => {
  it('replaces only that agent\'s prompt and system prompt', () => {
    const second = agent({ prompt: 'untouched' }, 'b')
    const nodes = [other, clean, second]
    const pair = resolvePair(nodes, { agentId: 'a', sides: ['id1', 'id2'] })!
    const [left, right] = pair.sides.map((side) => laneGraph(nodes, side))
    expect(left[0]).toBe(other)
    expect(left[2]).toBe(second)
    expect(left[1].data).toEqual({ ...clean.data, prompt: 'three points', systemPrompt: undefined })
    expect(right[1].data).toEqual(clean.data)
    expect(nodes[1]).toBe(clean)
  })
})

describe('two sides with the same text', () => {
  const twins = [v(1, 'three points'), v(2, 'five points'), v(3, 'three points', '')]

  it('says so on the pair, an empty system prompt being a missing one', () => {
    const nodes = [agent({ prompt: 'three points', promptVersions: twins, promptVersion: 3 })]
    expect(resolvePair(nodes, { agentId: 'a', sides: ['id1', 'id3'] })?.same).toBe(true)
    expect(resolvePair(nodes, { agentId: 'a', sides: ['id1', 'id2'] })?.same).toBe(false)
  })

  it('says so for an edit that equals another version', () => {
    const nodes = [agent({ prompt: 'three points', promptVersions: versions, promptVersion: 2 })]
    expect(resolvePair(nodes, { agentId: 'a', sides: ['id1', CURRENT] })?.same).toBe(true)
  })
})

describe('sideBySidePair', () => {
  const entry = (key: string, prompt: string, systemPrompt = '') => ({ key, prompt, systemPrompt })

  it('puts the entry compared with on the left, as the diff does', () => {
    expect(sideBySidePair('a', entry('id1', 'three'), entry(CURRENT, 'seven'))).toEqual({ agentId: 'a', sides: ['id1', CURRENT] })
  })

  it('is nothing without an entry to compare with, or when both hold the same text', () => {
    expect(sideBySidePair('a', null, entry('id2', 'five'))).toBeNull()
    expect(sideBySidePair('a', entry('id1', 'five'), entry('id2', 'five'))).toBeNull()
    expect(sideBySidePair('a', entry('id1', 'five', 'Be brief.'), entry('id2', 'five'))).not.toBeNull()
  })
})
