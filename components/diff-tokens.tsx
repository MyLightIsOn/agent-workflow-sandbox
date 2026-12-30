import React from 'react'
import type { DiffToken } from '@/lib/diff/word-diff'

/** One side of a diff: text both sides have is plain, text only this side has is highlighted */
export function renderTokens(tokens: DiffToken[], highlight: 'purple' | 'blue'): React.ReactNode {
  return tokens.map((t, i) => {
    if (t.type === 'equal') return <span key={i}>{t.text}</span>
    const cls = highlight === 'purple'
      ? 'bg-primary/20 text-primary rounded px-0.5'
      : 'bg-info/15 text-info rounded px-0.5'
    return <span key={i} className={cls}>{t.text}</span>
  })
}
