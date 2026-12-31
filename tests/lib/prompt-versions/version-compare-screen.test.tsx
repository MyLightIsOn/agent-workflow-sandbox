import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '@/app/page'
import { initialWorkflowState, useWorkflowStore } from '@/lib/store/workflow-store'
import type { TypedNode } from '@/types'

// The editor page as the store has it: which toolbar line and which columns Compare shows

const versions = [
  { id: 'one', number: 1, prompt: 'three points', savedAt: 1 },
  { id: 'two', number: 2, prompt: 'five points', savedAt: 2 },
]
const agent = (prompt: string): TypedNode =>
  ({ id: 'a', type: 'agent', position: { x: 0, y: 0 }, data: { name: 'Summariser', model: 'google/own', prompt, promptVersions: versions, promptVersion: 2 } }) as TypedNode

// A static render reads a store's initial state, so here every store gives its current state as that
vi.mock('zustand', async (original) => {
  const zustand = await original<typeof import('zustand')>()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any store's state
  const create = (initializer?: any): unknown => {
    if (!initializer) return create
    const api = zustand.createStore(initializer)
    api.getInitialState = api.getState
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return Object.assign((selector?: any) => zustand.useStore(api, selector), api)
  }
  return { ...zustand, create }
})

const render = (state: Partial<typeof initialWorkflowState>) => {
  useWorkflowStore.setState({ ...initialWorkflowState, compareMode: true, ...state })
  return renderToStaticMarkup(<App />)
}

afterEach(() => { useWorkflowStore.setState(initialWorkflowState) })

describe('the Compare screen', () => {
  it('lists the models when no versions are compared', () => {
    const html = render({ nodes: [agent('five points')] })
    expect(html).toContain('Compare models')
    expect(html).not.toContain('Compare versions')
    expect(html).not.toContain('Run again')
  })

  it('says which versions are compared, and heads a column with each', () => {
    const html = render({ nodes: [agent('five points')], versionCompare: { agentId: 'a', sides: ['one', 'two'] }, compareLogs: [[], []] })
    expect(html).toContain('Compare versions')
    expect(html).toContain('Comparing v1 and v2 of Summariser')
    expect(html).toContain('Run again')
    expect(html).toMatch(/>v1<[\s\S]*>v2</)
  })

  it('names two plain lanes when the compared pair is gone', () => {
    const html = render({ nodes: [agent('five points')], versionCompare: { agentId: 'a', sides: ['one', 'gone'] }, compareLogs: [[], []] })
    expect(html).toContain('no longer there')
    expect(html).toMatch(/Lane 1[\s\S]*Lane 2/)
  })
})
