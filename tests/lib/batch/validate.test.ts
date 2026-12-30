import { describe, expect, it } from 'vitest'
import { isRowResult } from '@/lib/batch/validate'
import type { Score } from '@/types/score'

const rules: Score = { nodeId: 'a', nodeName: 'Shape', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'The rule passed' }
const row = (scores?: unknown) => ({
  index: 0, inputs: ['x'], status: 'done', results: {}, outputs: [],
  latencyMs: 1, promptTokens: 0, completionTokens: 0, costUsd: 0,
  ...(scores === undefined ? {} : { scores }),
})

describe('isRowResult', () => {
  it('takes a row with scores and one without', () => {
    expect(isRowResult(row())).toBe(true)
    expect(isRowResult(row([]))).toBe(true)
    expect(isRowResult(row([rules, { ...rules, nodeId: 'b' }]))).toBe(true)
  })

  it('refuses a score that is not one, and a node scored twice', () => {
    expect(isRowResult(row([{ ...rules, value: 7 }]))).toBe(false)
    expect(isRowResult(row('Pass'))).toBe(false)
    expect(isRowResult(row([rules, rules]))).toBe(false)
  })

  it('refuses a row numbered below 0', () => {
    expect(isRowResult({ ...row(), index: -1 })).toBe(false)
    expect(isRowResult({ ...row([rules]), index: -1 })).toBe(false)
  })
})
