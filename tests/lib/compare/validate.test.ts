import { describe, expect, it } from 'vitest'
import { isCompareLanes, isRatingPatch, isRatings, laneAllowed } from '@/lib/compare/validate'
import type { CompareLane, Rating } from '@/types/compare-run'

const lane = (index: number, patch: Partial<Record<keyof CompareLane, unknown>> = {}) => ({
  index, model: 'openai/gpt-6-luna', displayName: 'Luna', status: 'completed', mode: 'mock',
  latencyMs: 5, promptTokens: 1, completionTokens: 2, costUsd: 0.1, agentCount: 1, preferred: false,
  outputs: [{ nodeId: 'r', nodeName: 'Answer', nodeType: 'output', output: 'text' }],
  ...patch,
}) as CompareLane
const two = [lane(0), lane(1)]

const rating: Rating = {
  id: 'x', runId: 'r', lane: -1, thumbs: null, rating: null, notes: '',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('isCompareLanes', () => {
  const score = { nodeId: 'a', nodeName: 'Shape', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'ok' }

  it('takes lanes with scores', () => {
    expect(isCompareLanes([lane(0, { scores: [score] } as never), lane(1, { scores: [] } as never)])).toBe(true)
  })

  it('refuses a lane with a score that is not one, or a node scored twice', () => {
    expect(isCompareLanes([lane(0, { scores: [{ ...score, value: 3 }] } as never)])).toBe(false)
    expect(isCompareLanes([lane(0, { scores: [score, score] } as never)])).toBe(false)
  })

  const version = { agentId: 'a', agentName: 'Summariser', number: 2, versionId: 'x', edited: false, prompt: 'five points', systemPrompt: 'Be brief.' }

  it('takes lanes that ran a version, saved or not', () => {
    const unsaved = { agentId: 'a', agentName: 'Summariser', edited: true, prompt: '' }
    expect(isCompareLanes([lane(0, { version }), lane(1, { version: unsaved })])).toBe(true)
  })

  it.each([
    ['not an object', 'v2'],
    ['no agent', { ...version, agentId: undefined }],
    ['an agent id that is not text', { ...version, agentId: 1 }],
    ['no prompt', { ...version, prompt: undefined }],
    ['a number that is not a whole number above 0', { ...version, number: 0 }],
    ['a version id that is not text', { ...version, versionId: 7 }],
    ['a system prompt that is not text', { ...version, systemPrompt: {} }],
    ['no edited flag', { ...version, edited: undefined }],
  ])('refuses a lane whose version has %s', (_case, bad) => {
    expect(isCompareLanes([lane(0, { version: bad }), lane(1)])).toBe(false)
  })

  it('takes a two-lane list', () => {
    expect(isCompareLanes(two)).toBe(true)
  })

  it('takes a failed lane with its error, and a preferred one', () => {
    expect(isCompareLanes([lane(1, { status: 'error', error: 'no key' }), lane(0, { preferred: true })])).toBe(true)
  })

  it('takes each mode, and a lane saved with the older live flag', () => {
    expect(isCompareLanes([lane(0, { mode: 'part-mock' }), lane(1, { mode: 'live' })])).toBe(true)
    expect(isCompareLanes([{ ...lane(0, { mode: undefined }), live: true }])).toBe(true)
  })

  it.each([
    ['is not a list', { lanes: two }],
    ['is empty', []],
    ['has a lane that is not an object', [null]],
    ['has a lane without outputs', [lane(0, { outputs: undefined })]],
    ['has an output without a node type', [lane(0, { outputs: [{ nodeId: 'r', nodeName: 'A', output: 't' }] })]],
    ['has a lane still running', [lane(0, { status: 'running' })]],
    ['has two lanes numbered 0', [lane(0), lane(0)]],
    ['skips a lane number', [lane(0), lane(2)]],
    ['has two preferred lanes', [lane(0, { preferred: true }), lane(1, { preferred: true })]],
    ['has a cost that is not finite', [lane(0, { costUsd: Infinity })]],
    ['has a token count that is a string', [lane(0, { promptTokens: '1' })]],
    ['has a negative agent count', [lane(0, { agentCount: -1 })]],
    ['has a fractional agent count', [lane(0, { agentCount: 1.5 })]],
    ['has a mode that is not one of the three', [lane(0, { mode: 'mixed' })]],
    ['has neither a mode nor the older live flag', [lane(0, { mode: undefined })]],
    ['has an older live flag that is not a boolean', [{ ...lane(0, { mode: undefined }), live: 'no' }]],
    ['has no preferred flag', [lane(0, { preferred: undefined })]],
    ['has an error that is not a string', [lane(0, { error: 3 })]],
    ['has a lane without a model', [lane(0, { model: undefined })]],
  ])('refuses one that %s', (_why, value) => {
    expect(isCompareLanes(value)).toBe(false)
  })
})

describe('isRatingPatch', () => {
  it.each([
    [{}], [{ thumbs: null }], [{ thumbs: false, rating: 1, notes: 'x'.repeat(10000) }], [{ rating: null, lane: 2 }],
  ])('takes %#', (value) => {
    expect(isRatingPatch(value)).toBe(true)
  })

  it.each([
    [null], [[]], [{ rating: 6 }], [{ rating: 0 }], [{ rating: 2.5 }], [{ thumbs: 'yes' }],
    [{ notes: null }], [{ notes: 'x'.repeat(10001) }],
  ])('refuses %#', (value) => {
    expect(isRatingPatch(value)).toBe(false)
  })
})

describe('isRatings', () => {
  it('takes a list of ratings, or none', () => {
    expect(isRatings([rating, { ...rating, lane: 0, thumbs: true, rating: 5 }])).toBe(true)
    expect(isRatings([])).toBe(true)
  })

  it.each([
    ['is not a list', rating],
    ['has an entry that is not an object', ['x']],
    ['has no id', [{ ...rating, id: undefined }]],
    ['has no run', [{ ...rating, runId: 1 }]],
    ['has a lane below -1', [{ ...rating, lane: -2 }]],
    ['has a fractional lane', [{ ...rating, lane: 0.5 }]],
    ['leaves out thumbs', [{ ...rating, thumbs: undefined }]],
    ['leaves out the rating', [{ ...rating, rating: undefined }]],
    ['leaves out the notes', [{ ...rating, notes: undefined }]],
    ['has a rating out of range', [{ ...rating, rating: 9 }]],
    ['has no creation date', [{ ...rating, createdAt: undefined }]],
    ['has no update date', [{ ...rating, updatedAt: 1 }]],
  ])('refuses one that %s', (_why, value) => {
    expect(isRatings(value)).toBe(false)
  })
})

describe('laneAllowed', () => {
  it('takes only the whole run when there are no lanes', () => {
    expect(laneAllowed(null, -1)).toBe(true)
    expect(laneAllowed(null, 0)).toBe(false)
  })

  it('takes only a lane of a compare run', () => {
    expect(laneAllowed(two, -1)).toBe(false)
    expect(laneAllowed(two, 1)).toBe(true)
    expect(laneAllowed(two, 2)).toBe(false)
  })
})
