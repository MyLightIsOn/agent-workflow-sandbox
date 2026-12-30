'use client';
import { formatCost } from '@/lib/format-cost';
import React, { useEffect, useState, useCallback } from 'react';
import type { ScoreSummary } from '@/lib/db/scores-repo';
import { summaryText } from '@/lib/score/summary';

export interface RunSummary {
  id: string;
  name: string;
  started_at: number;
  finished_at: number | null;
  status: 'completed' | 'error' | 'cancelled';
  total_cost: number | null;
  node_count: number | null;
  is_batch?: 0 | 1;
  is_compare?: 0 | 1;
  /** What the run's Score nodes gave, null when it has none */
  scores?: ScoreSummary | null;
}

interface RunTableProps {
  onView: (run: RunSummary) => void;
  /** A run was deleted, so the page's totals are out of date */
  onDeleted?: () => void;
}

const PAGE_SIZE = 25;

const STATUS_BADGE: Record<RunSummary['status'], string> = {
  completed: 'bg-success/15 text-success',
  error: 'bg-destructive/15 text-destructive',
  cancelled: 'bg-warning/15 text-warning',
};

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function formatDuration(started: number, finished: number | null): string {
  if (!finished) return '—';
  const ms = finished - started;
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export function RunTable({ onView, onDeleted }: RunTableProps) {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchRuns = useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(page * PAGE_SIZE),
    });
    if (search) params.set('search', search);
    if (status) params.set('status', status);

    fetch(`/api/runs?${params}`, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((data) => {
        setRuns(data.runs ?? []);
        setTotal(data.total ?? 0);
      })
      .catch((err) => { if (err.name !== 'AbortError') console.error(err); })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [page, search, status]);

  useEffect(() => {
    const cancel = fetchRuns();
    return cancel;
  }, [fetchRuns]);

  const handleDelete = (id: string) => {
    if (!confirm('Delete this run?')) return;
    fetch(`/api/runs/${id}`, { method: 'DELETE' })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); onDeleted?.(); return fetchRuns(); })
      .catch(console.error);
  };

  const handleExport = (id: string, name: string) => {
    const a = document.createElement('a');
    a.href = `/api/runs/${id}/export`;
    a.download = `run-${name}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="bg-card border rounded-lg overflow-hidden">
      {/* Filters */}
      <div className="flex items-center gap-2 p-3 border-b">
        <input
          type="text"
          placeholder="Search by name…"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(0); }}
          className="field w-56"
        />
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(0); }}
          className="field w-auto"
        >
          <option value="">All statuses</option>
          <option value="completed">Completed</option>
          <option value="error">Error</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <span className="font-mono text-[11px] text-muted-foreground ml-auto pr-1">{total} run{total !== 1 ? 's' : ''}</span>
      </div>

      {/* Table */}
      {loading ? (
        <div className="p-8 text-center text-muted-foreground/70 text-sm">Loading…</div>
      ) : runs.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground/70 text-sm">No runs found.</div>
      ) : (
        <table className="w-full text-[13px]">
          <thead className="border-b text-muted-foreground/80 text-[10.5px] uppercase tracking-[0.08em]">
            <tr>
              <th className="text-left px-4 py-2.5 font-medium">Name</th>
              <th className="text-left px-4 py-2.5 font-medium">Status</th>
              <th className="text-left px-4 py-2.5 font-medium">Score</th>
              <th className="text-left px-4 py-2.5 font-medium">Started</th>
              <th className="text-left px-4 py-2.5 font-medium">Duration</th>
              <th className="text-left px-4 py-2.5 font-medium">Cost</th>
              <th className="text-left px-4 py-2.5 font-medium">Nodes</th>
              <th className="text-left px-4 py-2.5 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {runs.map((run) => (
              <tr key={run.id} className="hover:bg-muted/40">
                <td className="px-4 py-2.5 font-medium text-foreground max-w-[200px] truncate">
                  {run.name}
                  {run.is_batch ? (
                    <span className="ml-2 rounded-full bg-info/15 px-2 py-0.5 text-[11px] font-medium text-info">batch</span>
                  ) : null}
                  {run.is_compare ? (
                    <span className="ml-2 rounded-full bg-info/15 px-2 py-0.5 text-[11px] font-medium text-info">compare</span>
                  ) : null}
                </td>
                <td className="px-4 py-2.5">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${STATUS_BADGE[run.status] ?? ''}`}>
                    <span className="size-1.5 rounded-full bg-current" />
                    {run.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">{summaryText(run.scores)}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{formatDate(run.started_at)}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{formatDuration(run.started_at, run.finished_at)}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                  {run.total_cost != null ? formatCost(run.total_cost) : '—'}
                </td>
                <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{run.node_count ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-0.5 -ml-1.5">
                    <button
                      onClick={() => onView(run)}
                      className="rounded px-1.5 py-0.5 text-primary hover:bg-primary/10 text-xs font-medium"
                    >
                      View
                    </button>
                    <button
                      onClick={() => handleExport(run.id, run.name)}
                      className="rounded px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground text-xs font-medium"
                    >
                      Export
                    </button>
                    <button
                      onClick={() => handleDelete(run.id)}
                      className="rounded px-1.5 py-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive text-xs font-medium"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t text-sm">
          <button
            onClick={() => setPage((p) => p - 1)}
            disabled={page === 0}
            className="h-7 rounded-md border border-input px-2.5 text-xs text-foreground/90 transition-colors hover:bg-accent disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Previous
          </button>
          <span className="text-muted-foreground">
            Page {page + 1} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= totalPages - 1}
            className="h-7 rounded-md border border-input px-2.5 text-xs text-foreground/90 transition-colors hover:bg-accent disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
