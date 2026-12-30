'use client'
import React, { useState } from 'react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { scoreCell, scoreHeader } from '@/lib/batch/score-columns'
import type { ResultColumn, RowResult, RowStatus } from '@/lib/batch/types'
import { RowDetail } from './row-detail'
import { formatCost } from '@/lib/format-cost'

const STATUS: Record<RowStatus, { label: string; style: string }> = {
  'not-run': { label: 'not run', style: 'text-muted-foreground' },
  running: { label: 'running', style: 'bg-info/15 text-info' },
  done: { label: 'done', style: 'bg-success/15 text-success' },
  'needs-review': { label: 'needs review', style: 'bg-warning/15 text-warning' },
  error: { label: 'error', style: 'bg-destructive/15 text-destructive' },
  cancelled: { label: 'cancelled', style: 'text-muted-foreground' },
}

const finished = (status: RowStatus) => status !== 'not-run' && status !== 'running'

const Cell = ({ text }: { text: string }) => (
  <td className="max-w-[240px] truncate px-3 py-1.5" title={text.slice(0, 300)}>{text}</td>
)

export function ResultsTable({ columns, resultColumns, scoreColumns = [], rows }: {
  columns: string[]
  resultColumns: ResultColumn[]
  /** One per Score node, shown after the results */
  scoreColumns?: ResultColumn[]
  rows: RowResult[]
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const open = rows.find((r) => r.index === openIndex)
  const headers = ['#', ...columns, 'Status', ...resultColumns.map((c) => c.name), ...scoreColumns.map((c) => scoreHeader(c, rows)), 'Time', 'Tokens', 'Cost']

  return (
    <>
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-card text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">
          <tr>{headers.map((h, i) => <th key={i} className="px-3 py-1.5 text-left font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.index} className="cursor-pointer hover:bg-muted/40" onClick={() => setOpenIndex(row.index)}>
              <td className="px-3 py-1.5 font-mono text-muted-foreground">
                <button type="button" aria-label={`Show row ${row.index + 1}`}>{row.index + 1}</button>
              </td>
              {columns.map((_, i) => <Cell key={i} text={row.inputs[i] ?? ''} />)}
              <td className="px-3 py-1.5">
                <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[row.status].style}`}>
                  {STATUS[row.status].label}
                </span>
              </td>
              {resultColumns.map((c) => <Cell key={c.nodeId} text={row.results[c.nodeId] ?? ''} />)}
              {scoreColumns.map((c) => (
                <td key={`score-${c.nodeId}`} className="whitespace-nowrap px-3 py-1.5 font-mono">{scoreCell(row, c.nodeId)}</td>
              ))}
              <td className="px-3 py-1.5 font-mono text-muted-foreground">
                {finished(row.status) ? `${(row.latencyMs / 1000).toFixed(1)}s` : ''}
              </td>
              <td className="px-3 py-1.5 font-mono text-muted-foreground">
                {finished(row.status) ? row.promptTokens + row.completionTokens : ''}
              </td>
              <td className="px-3 py-1.5 font-mono text-muted-foreground">
                {finished(row.status) ? formatCost(row.costUsd) : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <Dialog open={open !== undefined} onOpenChange={() => setOpenIndex(null)}>
        {open && (
          <DialogContent className="max-h-[80vh] w-[640px] max-w-[90vw] overflow-y-auto">
            <DialogHeader className="mb-3">
              <DialogTitle>Row {open.index + 1}: {STATUS[open.status].label}</DialogTitle>
              <DialogClose onClick={() => setOpenIndex(null)} />
            </DialogHeader>
            <RowDetail columns={columns} row={open} />
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}
