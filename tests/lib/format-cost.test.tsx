import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ResultsTable } from '@/components/batch/results-table'
import { StatsBar } from '@/components/history/stats-bar'
import { emptyRow } from '@/lib/batch/run-row'
import { formatCost } from '@/lib/format-cost'

describe('formatCost', () => {
  it.each([
    [0, '$0.0000'],
    [0.000004, '<$0.0001'],
    [0.00009, '<$0.0001'],
    [0.0001, '$0.0001'],
    [1.5, '$1.5000'],
  ])('writes %f as %s', (usd, text) => {
    expect(formatCost(usd)).toBe(text)
  })
})

describe('a cost too small for four decimals', () => {
  it('is not shown as nothing in a batch table', () => {
    const row = { ...emptyRow(0, ['a'], 'done'), costUsd: 0.000004 }
    expect(renderToStaticMarkup(<ResultsTable columns={['Q']} resultColumns={[]} rows={[row]} />)).toContain('&lt;$0.0001')
  })

  it('is not shown as nothing in the History total', () => {
    const stats = { total: 1, completed: 1, error: 0, cancelled: 0, total_cost: 0.000004, avg_duration_ms: 1 }
    expect(renderToStaticMarkup(<StatsBar stats={stats} />)).toContain('&lt;$0.0001')
  })
})
