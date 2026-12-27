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
})
