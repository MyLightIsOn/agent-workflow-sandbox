import { describe, expect, it } from 'vitest'
import { applyRow, matchColumns, resultColumns } from '@/lib/batch/columns'
import type { TypedNode } from '@/types'

const node = (id: string, type: string, data: object) =>
  ({ id, type, position: { x: 0, y: 0 }, data }) as TypedNode

const nodes = [
  node('q', 'prompt', { name: ' Question ', text: 'canvas question' }),
  node('t', 'prompt', { name: 'Tone', text: 'canvas tone' }),
  node('r', 'result', { name: 'Answer' }),
]

describe('matchColumns', () => {
  it('maps columns to Prompt nodes by name and lists the rest as ignored', () => {
    expect(matchColumns(['id', 'Question'], nodes)).toEqual({
      mapping: [{ column: 'Question', index: 1, nodeId: 'q' }],
      ignored: ['id'],
      problems: [],
    })
  })

  it('is case sensitive and needs at least one match', () => {
    expect(matchColumns(['question'], nodes).problems.join()).toMatch(/no column matches/i)
  })

  it('refuses a column whose name two Prompt nodes share', () => {
    const twice = [...nodes, node('q2', 'prompt', { name: 'Question', text: '' })]
    expect(matchColumns(['Question'], twice).problems.join()).toMatch(/Question/)
  })

  it('needs a Result node', () => {
    expect(matchColumns(['Question'], nodes.slice(0, 2)).problems.join()).toMatch(/result node/i)
  })
})

describe('resultColumns', () => {
  it('lists the Result nodes', () => {
    expect(resultColumns(nodes)).toEqual([{ nodeId: 'r', name: 'Answer' }])
  })
})

describe('applyRow', () => {
  const { mapping } = matchColumns(['Question'], nodes)

  it('sets the cell as written and leaves unmatched prompts alone', () => {
    const applied = applyRow(nodes, mapping, ['{{input}} $& $1'])
    expect(applied.map((n) => (n.data as { text?: string }).text)).toEqual(['{{input}} $& $1', 'canvas tone', undefined])
    expect((nodes[0].data as { text: string }).text).toBe('canvas question')
  })

  it('gives an empty cell empty text', () => {
    expect((applyRow(nodes, mapping, [''])[0].data as { text: string }).text).toBe('')
  })
})

describe('a semicolon-separated file', () => {
  const nodes = [
    { id: 'q', type: 'prompt', position: { x: 0, y: 0 }, data: { name: 'Question' } },
    { id: 'r', type: 'result', position: { x: 0, y: 0 }, data: { name: 'Answer' } },
  ] as never

  it('is named as the reason no column matches', () => {
    expect(matchColumns(['Question;Tone'], nodes).problems.join(' ')).toMatch(/semicolons/i)
  })

  it('is not suspected otherwise', () => {
    expect(matchColumns(['nobody'], nodes).problems.join(' ')).not.toMatch(/semicolons/i)
  })
})
