import { describe, expect, it } from 'vitest'
import { runVersions } from '@/lib/prompt-versions/run-versions'

const wf = (nodes: unknown[]) => JSON.stringify({ nodes, edges: [] })
const versions = [{ id: 'x', number: 1, prompt: 'a', savedAt: 1 }, { id: 'y', number: 2, prompt: 'b', savedAt: 2 }]

describe('prompt versions of a saved run', () => {
it('lists agents with a version, in order', () => {
  expect(runVersions(wf([
    { id: 'p', type: 'prompt', data: { text: 'hi' } },
    { id: 'a', type: 'agent', data: { name: 'Summariser', prompt: 'b', promptVersions: versions, promptVersion: 2 } },
    { id: 'b', type: 'agent', data: { prompt: 'c', promptVersions: versions, promptVersion: 1 } },
    { id: 'c', type: 'agent', data: { name: 'Plain', prompt: 'z' } },
  ]))).toEqual([
    { nodeId: 'a', name: 'Summariser', label: 'v2' },
    { nodeId: 'b', name: 'Agent', label: 'v1, edited' },
  ])
})
it('is empty for old runs and for what cannot be read', () => {
  expect(runVersions(wf([{ id: 'a', type: 'agent', data: { prompt: 'z' } }]))).toEqual([])
  expect(runVersions('not json')).toEqual([])
  expect(runVersions('{"nodes":"x"}')).toEqual([])
  expect(runVersions(wf([null, { id: 'a', type: 'agent' }]))).toEqual([])
})
})
