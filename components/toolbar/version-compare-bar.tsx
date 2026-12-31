'use client'

import React from 'react'
import { pairSentence, type ResolvedPair } from '@/lib/prompt-versions/compare-pair'

const BUTTON = 'inline-flex h-7 items-center rounded-md border border-input px-2 text-xs font-medium text-foreground/90 transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

/** What Compare shows in place of the model pickers while it runs two versions of one agent's prompt */
export function VersionCompareBar({ pair, running, onRunAgain, onModels }: {
  pair: ResolvedPair
  /** A run is going or paused */
  running: boolean
  onRunAgain: () => void
  /** Ends the version compare: Compare is about the model list again */
  onModels: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-xs text-foreground">{pairSentence(pair)}</span>
      <button type="button" className={BUTTON} disabled={running} onClick={onRunAgain}>Run again</button>
      <button type="button" className={BUTTON} disabled={running} onClick={onModels}>Compare models</button>
      {pair.mock && (
        <span className="text-[11px] text-muted-foreground">
          {pair.agentName} is in mock mode, so both lanes get the same canned reply.
        </span>
      )}
    </div>
  )
}
