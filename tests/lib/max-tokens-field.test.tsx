import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MaxTokensField, parseMaxTokens } from '@/components/properties/max-tokens-field'

const html = (value?: number) => renderToStaticMarkup(<MaxTokensField value={value} onChange={() => {}} />)

describe('max tokens field', () => {
  it('is empty when no limit is set, and says so', () => {
    expect(html()).toContain('value=""')
    expect(html()).toContain('placeholder="Not set"')
  })

  it('shows a limit that is set', () => {
    expect(html(500)).toContain('value="500"')
  })

  it.each([['250', 250], ['', undefined], ['0', undefined], ['-5', undefined], ['abc', undefined]])(
    'reads %j as %s', (typed, limit) => {
      expect(parseMaxTokens(typed)).toBe(limit)
    })
})
