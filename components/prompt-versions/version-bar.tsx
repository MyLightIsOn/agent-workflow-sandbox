'use client'

import React, { useState } from 'react'
import { readVersions, canSaveVersion, saveVersion, versionLabel, versionState } from '@/lib/prompt-versions/versions'
import { useWorkflowStore } from '@/lib/store/workflow-store'
import type { AgentData } from '@/types/agent'
import { VersionDialog } from './version-dialog'

const BUTTON = 'inline-flex h-6 items-center rounded-md border border-input px-2 text-[11px] font-medium text-foreground/90 transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

/** What a key does in the note field. An input method that is composing keeps its Enter and Escape */
export function noteKeyAction(key: string, composing: boolean): 'save' | 'cancel' | null {
  if (composing) return null
  return key === 'Enter' ? 'save' : key === 'Escape' ? 'cancel' : null
}

interface VersionBarProps {
  data: AgentData
  onChange: (patch: Partial<AgentData>) => void
}

/** The line under an agent's Prompt field: which version the fields hold, saving one, opening the history */
export function VersionBar(props: VersionBarProps) {
  // A half-typed note or an open dialog belongs to one agent
  const selectedId = useWorkflowStore((s) => s.selectedId)
  return <Bar key={selectedId} agentId={selectedId ?? ''} {...props} />
}

function Bar({ data, onChange, agentId }: VersionBarProps & { agentId: string }) {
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
          const action = noteKeyAction(e.key, e.nativeEvent.isComposing)
          if (action === 'save') save()
          else if (action === 'cancel') { e.stopPropagation(); stopNaming() }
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
          agentId={agentId}
          agentName={data.name || 'Agent'}
          data={data}
          onChange={onChange}
        />
      )}
    </div>
  )
}
