import { describe, it, expect } from 'vitest'
import { exportAnnotationsJson, exportAnnotationsCsv } from '@/lib/annotation/export'
import type { Rating } from '@/types/compare-run'

type Row = Rating & { model: string | null }

const sample: Row[] = [
  {
    id: 'id-1',
    runId: 'run-1',
    lane: 1,
    model: 'openai/gpt-6-luna',
    thumbs: true,
    rating: 5,
    notes: 'Great output',
    createdAt: '2026-04-02T10:00:00.000Z',
    updatedAt: '2026-04-02T10:01:00.000Z',
  },
  {
    id: 'id-2',
    runId: 'run-1',
    lane: -1,
    model: null,
    thumbs: null,
    rating: null,
    notes: '',
    createdAt: '2026-04-02T10:00:00.000Z',
    updatedAt: '2026-04-02T10:00:00.000Z',
  },
]

describe('exportAnnotationsJson', () => {
  it('returns valid JSON containing all annotations', () => {
    const json = exportAnnotationsJson(sample)
    const parsed = JSON.parse(json)
    expect(parsed).toHaveLength(2)
    expect(parsed[0].id).toBe('id-1')
  })
})

describe('exportAnnotationsCsv', () => {
  it('includes a header row and one data row per rating', () => {
    const lines = exportAnnotationsCsv(sample).split('\n')
    expect(lines).toHaveLength(3)  // header + 2 data rows
    expect(lines[0]).toBe('id,runId,lane,provider,thumbs,rating,notes,createdAt,updatedAt')
  })

  it('gives a lane row its lane and model', () => {
    const lines = exportAnnotationsCsv(sample).split('\n')
    expect(lines[1]).toBe(
      'id-1,run-1,1,openai/gpt-6-luna,true,5,Great output,2026-04-02T10:00:00.000Z,2026-04-02T10:01:00.000Z',
    )
  })

  it('writes lane 0 as 0', () => {
    const lines = exportAnnotationsCsv([{ ...sample[0], lane: 0 }]).split('\n')
    expect(lines[1]).toMatch(/^id-1,run-1,0,/)
  })

  it('escapes commas in notes with double-quotes', () => {
    const withComma: Row[] = [
      { ...sample[0], notes: 'Good, but verbose' },
    ]
    const csv = exportAnnotationsCsv(withComma)
    expect(csv).toContain('"Good, but verbose"')
  })

  it('leaves lane and provider empty for a whole-run rating', () => {
    const lines = exportAnnotationsCsv([sample[1]]).split('\n')
    expect(lines[1]).toMatch(/^id-2,run-1,,,/)
  })
})
