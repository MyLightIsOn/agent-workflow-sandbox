import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VersionDialog } from '@/components/prompt-versions/version-dialog'
import { Dialog } from '@/components/ui/dialog'
import { runInFlight } from '@/lib/store/selectors'
import type { AgentData } from '@/types/agent'

const versions = [
  { id: 'a', number: 1, prompt: 'three bullet points', savedAt: 1, note: 'first try' },
  { id: 'b', number: 2, prompt: 'five bullet points', savedAt: 2 },
]
const render = (data: AgentData) =>
  renderToStaticMarkup(<VersionDialog open onClose={() => {}} agentId="a" agentName="Summariser" data={data} onChange={() => {}} />)
const restoreButton = (html: string) => html.match(/<button[^>]*>Restore[^<]*<\/button>/)?.[0] ?? ''

describe('prompt version dialog', () => {
  it('names the agent and lists the versions with their notes', () => {
    const html = render({ prompt: 'five bullet points', promptVersions: versions, promptVersion: 2 })
    expect(html).toContain('Prompt versions · Summariser')
    expect(html).toContain('first try')
    expect(html.indexOf('>v2<')).toBeLessThan(html.indexOf('>v1<'))
  })

  it('does not offer to restore the version the fields already hold', () => {
    const button = restoreButton(render({ prompt: 'five bullet points', promptVersions: versions, promptVersion: 2 }))
    expect(button).toContain('Restore v2')
    expect(button).toContain(' disabled=""')
  })

  it('opens on unsaved text, which cannot be restored', () => {
    const html = render({ prompt: 'seven bullet points', promptVersions: versions, promptVersion: 2 })
    expect(html).toContain('Current (v2, edited)')
    expect(html).toContain('Not saved')
    expect(restoreButton(html)).toContain(' disabled=""')
  })

  it('renders nothing to read when there are no versions', () => {
    expect(render({ prompt: 'a' })).not.toContain('Restore')
  })
})

describe('running two versions side by side from the dialog', () => {
  afterEach(() => { vi.unstubAllEnvs() })
  const sideBySide = (html: string) => html.match(/<button[^>]*>Run side by side<\/button>/)?.[0] ?? ''

  it('offers the selected entry against the one it is compared with', () => {
    const button = sideBySide(render({ prompt: 'five bullet points', promptVersions: versions, promptVersion: 2 }))
    expect(button).not.toBe('')
    expect(button).not.toContain(' disabled=""')
  })

  it('is off when there is nothing to compare with', () => {
    const button = sideBySide(render({ prompt: 'three bullet points', promptVersions: versions.slice(0, 1), promptVersion: 1 }))
    expect(button).toContain(' disabled=""')
  })

  it('is not in the demo', () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO', '1')
    const html = render({ prompt: 'five bullet points', promptVersions: versions, promptVersion: 2 })
    expect(html).not.toContain('Run side by side')
    expect(html).toContain('Restore v2')
  })
})

describe('runInFlight', () => {
  it('is true for a single or compare run, paused included, and for a batch', () => {
    expect(runInFlight({ executionStatus: 'idle', batchActive: false })).toBe(false)
    expect(runInFlight({ executionStatus: 'running', batchActive: false })).toBe(true)
    expect(runInFlight({ executionStatus: 'paused', batchActive: false })).toBe(true)
    expect(runInFlight({ executionStatus: 'idle', batchActive: true })).toBe(true)
  })
})

describe('Dialog', () => {
  it('keeps the canvas shortcuts (delete the selected node) away from keys pressed inside it', () => {
    // React Flow ignores a key press whose target is inside `.nokey`
    expect(renderToStaticMarkup(<Dialog open onOpenChange={() => {}}>x</Dialog>)).toMatch(/class="[^"]*\bnokey\b/)
  })
})
