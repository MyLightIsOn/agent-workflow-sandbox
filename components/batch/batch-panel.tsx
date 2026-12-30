'use client'
import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { costSummary } from '@/lib/batch/estimate'
import { downloadBatchCsv } from '@/lib/batch/export-csv'
import { useBatchStore } from '@/lib/store/batch-store'
import { useWorkflowStore } from '@/lib/store/workflow-store'
import { ResultsTable } from './results-table'
import { SetupDialog } from './setup-dialog'
import { formatCost } from '@/lib/format-cost'

/** The "Batch" tab of the bottom panel */
export function BatchPanel() {
  const { rows, columns, resultColumns, scoreColumns, status, saveError, stop } = useBatchStore()
  const runBusy = useWorkflowStore((s) => s.executionStatus !== 'idle')
  const [setupOpen, setSetupOpen] = useState(false)
  const running = status === 'running'
  const cost = costSummary(rows, running)

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 px-3 py-1.5 text-xs">
        {running ? (
          <Button variant="destructive" size="sm" onClick={stop}>Stop</Button>
        ) : (
          <Button size="sm" onClick={() => setSetupOpen(true)} disabled={runBusy}>
            {rows.length > 0 ? 'Run again' : 'Load dataset'}
          </Button>
        )}
        {cost && (
          <span className="text-muted-foreground">
            {cost.label}: <span className="font-mono">{formatCost(cost.usd)}</span>
          </span>
        )}
        {rows.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadBatchCsv(useWorkflowStore.getState().workflowName, columns, resultColumns, rows, scoreColumns)}
          >
            Export CSV
          </Button>
        )}
        {saveError && <span className="text-destructive">{saveError}</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length > 0 ? (
          <ResultsTable columns={columns} resultColumns={resultColumns} scoreColumns={scoreColumns} rows={rows} />
        ) : (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            Run the workflow once for each row of a CSV file and compare the results.
          </p>
        )}
      </div>
      {setupOpen && <SetupDialog onClose={() => setSetupOpen(false)} />}
    </div>
  )
}
