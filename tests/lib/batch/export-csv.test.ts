import { describe, expect, it } from 'vitest'
import { batchToCsv } from '@/lib/batch/export-csv'
import { emptyRow } from '@/lib/batch/run-row'

const results = [{ nodeId: 'a', name: 'Answer' }, { nodeId: 'b', name: 'Answer' }]

describe('batchToCsv', () => {
  it('writes inputs, status, one column per Result, then the figures', () => {
    const row = {
      ...emptyRow(0, ['hi'], 'error'), results: { a: '=SUM(A1)' }, error: 'boom',
      latencyMs: 12, promptTokens: 3, completionTokens: 4, costUsd: 0.000001,
    }
    expect(batchToCsv(['Q'], results, [row])).toBe(
      'Q,status,Answer,Answer (2),latency_ms,prompt_tokens,completion_tokens,cost_usd,error\r\n' +
      "hi,error,'=SUM(A1),,12,3,4,0.000001,boom",
    )
  })

  it('keeps headers distinct when an input column takes a name of its own', () => {
    expect(batchToCsv(['status'], [], []).startsWith('status,status (2),')).toBe(true)
  })

  describe('with score columns', () => {
    const pass = { nodeId: 's1', nodeName: 'Check', mode: 'rules' as const, scale: 'pass-fail' as const, value: 1, passed: true, reason: 'All 1 rules passed' }
    const four = { nodeId: 's2', nodeName: 'Check', mode: 'judge' as const, scale: '1-5' as const, value: 4, passed: true, reason: 'Clear, with one slip', model: 'openai/gpt-6-luna' }
    const columns = [{ nodeId: 's1', name: 'Check' }, { nodeId: 's2', name: 'Check' }]

    it('writes a score and a reason per Score node after the results, told apart by number', () => {
      const scored = { ...emptyRow(0, ['hi'], 'done'), results: { a: 'yes' }, scores: [pass, four] }
      const bare = { ...emptyRow(1, ['yo'], 'error'), error: 'boom' }
      expect(batchToCsv(['Q'], [results[0]], [scored, bare], columns)).toBe(
        'Q,status,Answer,Check score,Check reason,Check score (2),Check reason (2),latency_ms,prompt_tokens,completion_tokens,cost_usd,error\r\n' +
        'hi,done,yes,Pass,All 1 rules passed,4,"Clear, with one slip",0,0,0,0,\r\n' +
        'yo,error,,,,,,0,0,0,0,boom',
      )
    })

    it('marks the score column of a mock judge, so its made-up score is not read as a real one', () => {
      const mock = { ...four, mock: true, reason: 'Mock judge: no model was called' }
      const csv = batchToCsv(['Q'], [], [{ ...emptyRow(0, ['hi'], 'done'), scores: [pass, mock] }], columns)
      expect(csv.split('\r\n')[0]).toBe('Q,status,Check score,Check reason,Check score (mock),Check reason (2),latency_ms,prompt_tokens,completion_tokens,cost_usd,error')
    })

    it('writes the same file as before when there are none', () => {
      expect(batchToCsv(['Q'], results, [], [])).toBe(batchToCsv(['Q'], results, []))
    })
  })
})
