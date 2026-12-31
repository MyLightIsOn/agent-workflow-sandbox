import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ConsoleColumn } from '@/components/compare-console/column'
import { VersionCompareBar } from '@/components/toolbar/version-compare-bar'
import type { ResolvedPair } from '@/lib/prompt-versions/compare-pair'

const side = (label: string) => ({ label, version: { agentId: 'a', agentName: 'Summariser', edited: false, prompt: label } })
const pair = (mock: boolean, same = false): ResolvedPair =>
  ({ agentId: 'a', agentName: 'Summariser', model: 'openai/x', mock, same, sides: [side('v1'), side('v2, edited')] })
const render = (mock: boolean, running = false) =>
  renderToStaticMarkup(<VersionCompareBar pair={pair(mock)} running={running} onRunAgain={() => {}} onModels={() => {}} />)
const button = (html: string, text: string) => html.match(new RegExp(`<button[^>]*>${text}</button>`))?.[0] ?? ''

describe('version compare bar', () => {
  it('says what is compared and offers to run again or go back to models', () => {
    const html = render(false)
    expect(html).toContain('Comparing v1 and v2, edited of Summariser')
    expect(button(html, 'Run again')).not.toContain(' disabled=""')
    expect(button(html, 'Compare models')).not.toContain(' disabled=""')
    expect(html).not.toContain('mock mode')
  })

  it('says when both lanes will get the same canned reply', () => {
    expect(render(true)).toContain('Summariser is in mock mode, so both lanes get the same canned reply.')
  })

  it('says when the pair is gone, and still offers the models', () => {
    const html = renderToStaticMarkup(<VersionCompareBar pair={null} running={false} onRunAgain={() => {}} onModels={() => {}} />)
    expect(html).toContain('no longer there')
    expect(html).not.toContain('Run again')
    expect(button(html, 'Compare models')).not.toContain(' disabled=""')
  })

  it('does not offer to run two sides that hold the same text', () => {
    const html = renderToStaticMarkup(<VersionCompareBar pair={pair(false, true)} running={false} onRunAgain={() => {}} onModels={() => {}} />)
    expect(button(html, 'Run again')).toContain(' disabled=""')
    expect(button(html, 'Compare models')).not.toContain(' disabled=""')
    expect(html).toContain('Both sides have the same text, so there is nothing to compare.')
    expect(render(false)).not.toContain('same text')
  })

  it('holds both buttons during a run', () => {
    const html = render(false, true)
    expect(button(html, 'Run again')).toContain(' disabled=""')
    expect(button(html, 'Compare models')).toContain(' disabled=""')
  })
})

describe('compare column header', () => {
  it('shows the agent beside a version label', () => {
    const html = renderToStaticMarkup(<ConsoleColumn provider="openai/x" displayName="v2" detail="Summariser" logs={[]} />)
    expect(html).toContain('v2')
    expect(html).toContain('Summariser')
  })
})
