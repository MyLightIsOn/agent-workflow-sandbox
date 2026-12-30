'use client'
import React from 'react'
import { RunScores } from '@/components/history/run-scores'
import type { RowResult } from '@/lib/batch/types'

function Block({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <div className="eyebrow mb-1">{label}</div>
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-muted/40 px-3 py-2 text-xs text-foreground/90">
        {text || '(empty)'}
      </pre>
    </div>
  )
}

/** Everything one row was given and produced */
export function RowDetail({ columns, row }: { columns: string[]; row: RowResult }) {
  return (
    <div className="space-y-3">
      {row.error && <p className="rounded-md bg-destructive/15 px-3 py-2 text-xs text-destructive">{row.error}</p>}
      {columns.map((column, i) => <Block key={`in-${i}`} label={column} text={row.inputs[i] ?? ''} />)}
      <RunScores scores={row.scores ?? []} />
      {row.outputs.map((o) => <Block key={o.nodeId} label={`${o.nodeName} output`} text={o.output} />)}
    </div>
  )
}
