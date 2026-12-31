import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { noteKeyAction, VersionBar } from '@/components/prompt-versions/version-bar'
import type { AgentData } from '@/types/agent'

const render = (data: AgentData) => renderToStaticMarkup(<VersionBar data={data} onChange={() => {}} />)
const v1 = { id: 'x', number: 1, prompt: 'a', savedAt: 1 }

describe('prompt version bar', () => {
  it('says there are no versions and offers only Save', () => {
    const html = render({ prompt: 'a' })
    expect(html).toContain('No saved versions')
    expect(html).toContain('Save version')
    expect(html).not.toContain('History')
  })

  it('shows the label and the history count, and disables Save when clean', () => {
    const html = render({ prompt: 'a', promptVersions: [v1], promptVersion: 1 })
    expect(html).toContain('v1')
    expect(html).toContain('History (1)')
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>Save version/)
  })

  it('shows the edited label and lets it be saved', () => {
    const html = render({ prompt: 'b', promptVersions: [v1], promptVersion: 1 })
    expect(html).toContain('v1, edited')
    expect(html).not.toMatch(/<button[^>]* disabled=""[^>]*>Save version/)
  })

  it('says when the text is based on no version', () => {
    expect(render({ prompt: 'b', promptVersions: [v1] })).toContain('Not saved as a version')
  })

  it('does not offer to save an empty prompt', () => {
    expect(render({ prompt: '' })).toMatch(/<button[^>]* disabled=""[^>]*>Save version/)
  })
})

describe('keys in the note field', () => {
  it('saves on Enter and cancels on Escape', () => {
    expect(noteKeyAction('Enter', false)).toBe('save')
    expect(noteKeyAction('Escape', false)).toBe('cancel')
    expect(noteKeyAction('a', false)).toBeNull()
  })
  it('leaves Enter and Escape to an input method that is composing', () => {
    expect(noteKeyAction('Enter', true)).toBeNull()
    expect(noteKeyAction('Escape', true)).toBeNull()
  })
})
