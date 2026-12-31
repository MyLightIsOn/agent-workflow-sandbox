'use client'

import React from 'react'
import { pairSentence, type ResolvedPair } from '@/lib/prompt-versions/compare-pair'

const BUTTON = 'inline-flex h-7 items-center rounded-md border border-input px-2 text-xs font-medium text-foreground/90 transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

/** What Compare shows in place of the model pickers while it runs two versions of one agent's prompt */
export function VersionCompareBar({ pair, running, onRunAgain, onModels }: {
  /** Null when the pair no longer stands: a version or the agent is gone, or the unsaved edit was saved or typed back */
  pair: ResolvedPair | null
  /** A run is going or paused */
  running: boolean
  onRunAgain: () => void
  /** Ends the version compare: Compare is about the model list again */
  onModels: () => void
}) {
  if (!pair) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-xs text-muted-foreground">The versions that were compared are no longer there.</span>
        <button type="button" className={BUTTON} disabled={running} onClick={onModels}>Compare models</button>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-xs text-foreground">{pairSentence(pair)}</span>
      <button type="button" className={BUTTON} disabled={running || pair.same} onClick={onRunAgain}>Run again</button>
      <button type="button" className={BUTTON} disabled={running} onClick={onModels}>Compare models</button>
      {pair.same && (
        <span className="text-[11px] text-muted-foreground">Both sides have the same text, so there is nothing to compare.</span>
      )}
      {pair.mock && !pair.same && (
        <span className="text-[11px] text-muted-foreground">
          {pair.agentName} is in mock mode, so both lanes get the same canned reply.
        </span>
      )}
    </div>
  )
}
