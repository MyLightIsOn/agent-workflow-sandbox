'use client'

import React, { useMemo, useState } from 'react'
import { TextBlock } from './text-block'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { CURRENT, defaultCompareKey, diffEntries, resolvePick, versionEntries } from '@/lib/prompt-versions/entries'
import { restoreVersion } from '@/lib/prompt-versions/versions'
import { isDemo } from '@/lib/demo'
import { sideBySidePair } from '@/lib/prompt-versions/compare-pair'
import { startVersionCompareRun } from '@/lib/store/compare-run'
import { runInFlight } from '@/lib/store/selectors'
import { useWorkflowStore } from '@/lib/store/workflow-store'
import type { DiffToken } from '@/lib/diff/word-diff'
import type { AgentData } from '@/types/agent'

function savedAtLabel(savedAt: number): string {
  return new Date(savedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** The saved versions of one agent's prompt: read one, set two against each other, run two side by side, put one back */
export function VersionDialog({ open, onClose, agentId, agentName, data, onChange }: {
  open: boolean
  onClose: () => void
  /** The node, for running two of its versions side by side */
  agentId: string
  agentName: string
  data: AgentData
  onChange: (patch: Partial<AgentData>) => void
}) {
  const running = useWorkflowStore(runInFlight)
  const entries = useMemo(() => versionEntries(data), [data])
  const [picked, setPicked] = useState<{ selected: string; compare: string | null } | null>(null)
  const { selected, compared } = resolvePick(entries, picked)

  const diff = useMemo(
    () => (selected && compared ? diffEntries(compared, selected) : null),
    [selected, compared],
  )

  if (!selected) return <Dialog open={open} onOpenChange={onClose}>{null}</Dialog>

  const select = (key: string) => setPicked({ selected: key, compare: defaultCompareKey(entries, key) })
  const sides = (tokens: { left: DiffToken[]; right: DiffToken[] } | null | undefined) =>
    tokens && compared ? { ...tokens, leftLabel: compared.label, rightLabel: selected.label } : null
  const canRestore = !running && !selected.isCurrent && selected.key !== CURRENT
  const restore = () => {
    const patch = restoreVersion(data, selected.key)
    if (patch) onChange(patch)
  }
  const pair = sideBySidePair(agentId, compared, selected)
  const runSideBySide = () => {
    if (!pair) return
    void startVersionCompareRun(pair)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="w-[min(56rem,calc(100vw-2rem))] max-w-4xl">
        <DialogHeader className="mb-4">
          <DialogTitle>Prompt versions · {agentName}</DialogTitle>
          <DialogClose onClick={onClose} />
        </DialogHeader>

        <div className="grid grid-cols-[14rem_1fr] gap-4">
          <ul className="max-h-[60vh] space-y-1 overflow-y-auto" aria-label="Versions">
            {entries.map((entry) => (
              <li key={entry.key}>
                <button
                  type="button"
                  aria-current={entry.key === selected.key}
                  onClick={() => select(entry.key)}
                  className={`w-full rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                    entry.key === selected.key ? 'border-primary/50 bg-primary/10' : 'border-transparent hover:bg-accent'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <span className="truncate">{entry.label}</span>
                    {entry.isCurrent && entry.key !== CURRENT && (
                      <span className="rounded bg-success/15 px-1.5 text-[10px] font-medium text-success">current</span>
                    )}
                  </div>
                  {entry.savedAt !== undefined && (
                    <div className="text-[11px] text-muted-foreground">{savedAtLabel(entry.savedAt)}</div>
                  )}
                  {entry.key === CURRENT && <div className="text-[11px] text-muted-foreground">Not saved</div>}
                  {entry.note && <div className="truncate text-[11px] text-muted-foreground" title={entry.note}>“{entry.note}”</div>}
                </button>
              </li>
            ))}
          </ul>

          <div className="flex min-w-0 flex-col gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Compare with
              <select
                className="field h-7 w-auto text-xs"
                value={compared?.key ?? ''}
                onChange={(e) => setPicked({ selected: selected.key, compare: e.target.value || null })}
              >
                <option value="">No comparison</option>
                {entries.filter((entry) => entry.key !== selected.key).map((entry) => (
                  <option key={entry.key} value={entry.key}>{entry.label}</option>
                ))}
              </select>
            </label>

            <div className="max-h-[60vh] space-y-3 overflow-y-auto">
              {(diff ? diff.systemPrompt !== null : selected.systemPrompt !== '') && (
                <TextBlock title="System prompt" plain={selected.systemPrompt} sides={sides(diff?.systemPrompt)} />
              )}
              <TextBlock title="Prompt" plain={selected.prompt} sides={sides(diff?.prompt)} />
            </div>

            <div className="flex items-center justify-end gap-3">
              {running && <span className="text-[11px] text-muted-foreground">A version cannot be restored or run during a run.</span>}
              {!isDemo() && (
                <button
                  type="button"
                  disabled={running || !pair}
                  onClick={runSideBySide}
                  title={!compared
                    ? 'Pick an entry under "Compare with" first'
                    : pair
                      ? `Run the workflow once with ${compared.label} and once with ${selected.label}, side by side on the Compare screen`
                      : `${compared.label} and ${selected.label} have the same text, so there is nothing to compare`}
                  className="inline-flex h-8 items-center rounded-md border border-input px-3 text-xs font-medium text-foreground/90 transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50"
                >
                  Run side by side
                </button>
              )}
              <button
                type="button"
                disabled={!canRestore}
                onClick={restore}
                className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50"
              >
                {selected.key === CURRENT ? 'Restore' : `Restore ${selected.label}`}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
