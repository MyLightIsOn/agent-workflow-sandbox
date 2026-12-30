import { describe, expect, it } from 'vitest'
import { promptFieldsByNode, promptFieldsOf, withPromptsAsRun } from '@/lib/prompt-versions/ran-with'
import type { TypedNode } from '@/types'

const agent = (id: string, data: Record<string, unknown>) => ({ id, type: 'agent', position: { x: 0, y: 0 }, data }) as TypedNode
const versions = [{ id: 'x', number: 1, prompt: 'a', savedAt: 1 }]

describe('prompt fields a run used', () => {
  it('reads the four fields of agents only', () => {
    expect(promptFieldsOf(agent('a', { prompt: 'p', name: 'A' }))).toEqual({ prompt: 'p', systemPrompt: undefined, promptVersions: undefined, promptVersion: undefined })
    expect(promptFieldsOf({ id: 'r', type: 'result', position: { x: 0, y: 0 }, data: {} } as TypedNode)).toBeNull()
  })

  it('overlays what ran and leaves everything else', () => {
    const start = [agent('a', { prompt: 'old', promptVersions: versions, promptVersion: 1, model: 'm' }), agent('b', { prompt: 'b' })]
    const ranWith = promptFieldsByNode(start)
    const end = [agent('a', { prompt: 'new', systemPrompt: 's', promptVersions: [], preview: 'out', model: 'm2' }), agent('b', { prompt: 'b' }), agent('c', { prompt: 'added' })]
    const saved = withPromptsAsRun(end, ranWith)
    expect(saved[0].data).toEqual({ prompt: 'old', systemPrompt: undefined, promptVersions: versions, promptVersion: 1, preview: 'out', model: 'm2' })
    expect(saved[2]).toBe(end[2])
  })
})
