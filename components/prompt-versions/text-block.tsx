import React from 'react'
import { renderTokens } from '@/components/diff-tokens'
import type { DiffToken } from '@/lib/diff/word-diff'

/** One text, or the two sides of its diff */
export function TextBlock({ title, plain, sides }: {
  title: string
  plain: string
  sides: { left: DiffToken[]; right: DiffToken[]; leftLabel: string; rightLabel: string } | null
}) {
  const body = 'whitespace-pre-wrap break-words font-mono text-xs text-foreground/90'
  return (
    <div>
      <div className="eyebrow mb-1.5">{title}</div>
      {sides ? (
        <div className="grid grid-cols-2 gap-3">
          {([['left', 'purple'], ['right', 'blue']] as const).map(([side, colour]) => (
            <div key={side} className="rounded-md border border-border bg-card p-2.5">
              <div className="mb-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                {side === 'left' ? sides.leftLabel : sides.rightLabel}
              </div>
              <div className={body}>{renderTokens(sides[side], colour)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className={`rounded-md border border-border bg-card p-2.5 ${body}`}>
          {plain || <span className="text-muted-foreground">(empty)</span>}
        </div>
      )}
    </div>
  )
}
