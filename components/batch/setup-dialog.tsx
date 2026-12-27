'use client'
import React, { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { MAX_ROWS, parseCsv } from '@/lib/batch/csv'
import { planBatch } from '@/lib/batch/plan'
import type { Dataset } from '@/lib/batch/types'
import { priceLabel } from '@/lib/execution/live-summary'
import { MAX_CONCURRENCY, useBatchStore } from '@/lib/store/batch-store'
import { useWorkflowStore } from '@/lib/store/workflow-store'
import { DEFAULT_OUTPUT_TOKENS } from '@/lib/batch/estimate'
import { formatCost } from '@/lib/format-cost'

/** Load rows, see what they will run and cost, start. Mounted while open */
export function SetupDialog({ onClose }: { onClose: () => void }) {
  const nodes = useWorkflowStore((s) => s.nodes)
  const edges = useWorkflowStore((s) => s.edges)
  const busy = useWorkflowStore((s) => s.executionStatus !== 'idle' || s.batchActive)
  const { concurrency, setConcurrency, setDataset, start } = useBatchStore()
  const [dataset, setLocal] = useState<Dataset | null>(() => useBatchStore.getState().dataset)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const plan = useMemo(() => (dataset ? planBatch(nodes, edges, dataset) : null), [nodes, edges, dataset])

  const load = (csv: string) => {
    const parsed = parseCsv(csv)
    setLocal(parsed.ok ? parsed.dataset : null)
    setError(parsed.ok ? null : parsed.error)
  }

  const handleStart = () => {
    if (!dataset) return
    setDataset(dataset)
    void start()
    onClose()
  }

  const models = plan ? [...plan.live.agentModels, ...plan.live.judgeModels] : []

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[85vh] w-[560px] max-w-[90vw] overflow-y-auto">
        <DialogHeader className="mb-4">
          <DialogTitle>Run a dataset</DialogTitle>
          <DialogClose onClick={onClose} />
        </DialogHeader>

        <div className="space-y-3 text-[13px]">
          <p className="text-muted-foreground">
            CSV with a header row, up to {MAX_ROWS} rows. A column fills the Prompt node with the same name.
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            className="field w-full"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void file.text().then((csv) => { setText(csv); load(csv) })
            }}
          />
          <textarea
            aria-label="CSV text"
            placeholder={'Question,Tone\n"How do refunds work?",friendly'}
            className="field h-28 w-full font-mono text-xs"
            value={text}
            onChange={(e) => { setText(e.target.value); load(e.target.value) }}
          />
          {error && text && <p className="text-destructive">{error}</p>}

          {plan && dataset && (
            <>
              <p>
                <strong>{dataset.rows.length}</strong> {dataset.rows.length === 1 ? 'row' : 'rows'}.
                {plan.mapping.length > 0 && ` Filling: ${plan.mapping.map((m) => m.column).join(', ')}.`}
                {plan.ignored.length > 0 && ` Ignored (no Prompt node): ${plan.ignored.join(', ')}.`}
              </p>
              {plan.problems.map((p) => (
                <p key={p} className="rounded-md bg-destructive/15 px-3 py-2 text-destructive">{p}</p>
              ))}
              {models.length > 0 && (
                <ul className="space-y-0.5">
                  {models.map((m) => (
                    <li key={`${m.model}-${m.usedBy.join()}`}>
                      <span className="font-medium">{m.displayName}</span>{' '}
                      <span className="text-muted-foreground">{priceLabel(m)} · {m.usedBy.join(', ')}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p>
                Cost, a rough upper estimate:{' '}
                <span className="font-mono">{models.length === 0 ? '$0 (all mock)' : formatCost(plan.estimate.usd)}</span>
              </p>
              {plan.estimate.unpriced.length > 0 && (
                <p className="text-warning">Not included, price not known: {plan.estimate.unpriced.join(', ')}.</p>
              )}
              {plan.estimate.assumedOutput && (
                <p className="text-muted-foreground">
                  Agents with no max tokens are assumed to write {DEFAULT_OUTPUT_TOKENS} each. A model with no limit can write more.
                </p>
              )}
              {plan.estimate.uncountedTools && models.length > 0 && (
                <p className="text-muted-foreground">Text returned by tools is not counted.</p>
              )}
              {plan.hasHttp && (
                <p className="text-warning">HTTP nodes send their request once per row, with whatever it changes.</p>
              )}
            </>
          )}

          <label className="flex items-center gap-2">
            Rows at once
            <input
              type="number"
              min={1}
              max={MAX_CONCURRENCY}
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              className="field w-20"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={handleStart} disabled={!plan || plan.problems.length > 0 || busy}>Start</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
