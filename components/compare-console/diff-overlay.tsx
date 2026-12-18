'use client'

import React from 'react'
import { wordDiff } from '@/lib/diff/word-diff'
import { sentenceDiff } from '@/lib/diff/sentence-diff'
import type { DiffToken } from '@/lib/diff/word-diff'

export type DiffMode = 'word' | 'sentence'

interface DiffOverlayProps {
  mode: DiffMode
  /** Full text output from left (base) provider */
  leftOutput: string
  /** Full text output from right (compare) provider */
  rightOutput: string
  /** When true, swap which side is treated as baseline */
  flipped: boolean
}

function renderTokens(tokens: DiffToken[], highlight: 'purple' | 'blue'): React.ReactNode {
  return tokens.map((t, i) => {
    if (t.type === 'equal') return <span key={i}>{t.text}</span>
    const cls = highlight === 'purple'
      ? 'bg-primary/20 text-primary rounded px-0.5'
      : 'bg-info/15 text-info rounded px-0.5'
    return <span key={i} className={cls}>{t.text}</span>
  })
}

export function DiffOverlay({ mode, leftOutput, rightOutput, flipped }: DiffOverlayProps) {
  const base = flipped ? rightOutput : leftOutput
  const compare = flipped ? leftOutput : rightOutput

  const result = mode === 'word'
    ? wordDiff(base, compare)
    : sentenceDiff(base, compare)

  const isSentenceMode = mode === 'sentence'
  const gap = isSentenceMode ? 'space-y-1' : 'whitespace-pre-wrap'

  return (
    <div className="flex flex-col h-full">
      {/* Summary bar */}
      <div className="flex items-center gap-4 px-3 py-1.5 border-b border-border bg-muted/40 text-xs text-muted-foreground shrink-0">
        <span>
          Length Δ: {Math.abs(leftOutput.length - rightOutput.length)} chars
        </span>
        <span>
          Divergence: <span className="text-foreground font-medium">{result.divergencePct}%</span>
        </span>
        <span className="ml-auto text-muted-foreground/70">
          <span className="text-primary">■</span> base-only &nbsp;
          <span className="text-info">■</span> compare-only
        </span>
      </div>

      {/* Two panels side by side */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left panel (base = purple highlights) */}
        <div className="flex-1 overflow-y-auto p-3 font-mono text-xs border-r border-border">
          <div className="text-muted-foreground text-[10px] mb-2 uppercase tracking-wider">
            {flipped ? 'Compare' : 'Base'}
          </div>
          <div className={gap}>
            {renderTokens(result.left, 'purple')}
          </div>
        </div>

        {/* Right panel (compare = blue highlights) */}
        <div className="flex-1 overflow-y-auto p-3 font-mono text-xs">
          <div className="text-muted-foreground text-[10px] mb-2 uppercase tracking-wider">
            {flipped ? 'Base' : 'Compare'}
          </div>
          <div className={gap}>
            {renderTokens(result.right, 'blue')}
          </div>
        </div>
      </div>
    </div>
  )
}
