'use client'

import React, { useState } from 'react'
import { readVersions, canSaveVersion, saveVersion, versionLabel, versionState } from '@/lib/prompt-versions/versions'
import type { AgentData } from '@/types/agent'
import { VersionDialog } from './version-dialog'

const BUTTON = 'inline-flex h-6 items-center rounded-md border border-input px-2 text-[11px] font-medium text-foreground/90 transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

/** The line under an agent's Prompt field: which version the fields hold, saving one, opening the history */
export function VersionBar({ data, onChange }: {
  data: AgentData
  onChange: (patch: Partial<AgentData>) => void
}) {
  const [naming, setNaming] = useState(false)
  const [note, setNote] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)

  const count = readVersions(data).length
  const label = versionLabel(versionState(data))
    ?? (count === 0 ? 'No saved versions' : 'Not saved as a version')

  const stopNaming = () => { setNaming(false); setNote('') }
  const save = () => {
    const patch = saveVersion(data, { id: crypto.randomUUID(), now: Date.now(), note })
    if (patch) onChange(patch)
    stopNaming()
  }

  if (naming) {
    return (
      <input
        autoFocus
        aria-label="Note for this version"
        className="field h-7 text-xs"
        placeholder="Note (optional). Enter saves, Esc cancels"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={stopNaming}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          else if (e.key === 'Escape') { e.stopPropagation(); stopNaming() }
        }}
      />
    )
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className="mr-auto truncate font-mono text-[11px] text-muted-foreground" title="Prompt version">{label}</span>
      <button type="button" className={BUTTON} disabled={!canSaveVersion(data)} onClick={() => setNaming(true)}>Save version</button>
      {count > 0 && (
        <button type="button" className={BUTTON} onClick={() => setHistoryOpen(true)}>History ({count})</button>
      )}
      {historyOpen && (
        <VersionDialog
          open
          onClose={() => setHistoryOpen(false)}
          agentName={data.name || 'Agent'}
          data={data}
          onChange={onChange}
        />
      )}
    </div>
  )
}
