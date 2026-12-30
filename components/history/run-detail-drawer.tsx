'use client';
import { formatCost } from '@/lib/format-cost';
import { AnnotationBar } from '@/components/annotation-bar';
import { parseWorkflowJSON } from '@/lib/parseWorkflow';
import React, { useEffect, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useWorkflowStore } from '@/lib/store/workflow-store';
import { CompareLanes } from '@/components/history/compare-lanes';
import { ResultsTable } from '@/components/batch/results-table';
import { downloadBatchCsv } from '@/lib/batch/export-csv';
import { savedScoreColumns } from '@/lib/batch/score-columns';
import { WHOLE_RUN, type CompareLane, type Rating } from '@/types/compare-run';
import type { ResultColumn, RowResult } from '@/lib/batch/types';
import type { StoredScore } from '@/types/score';
import { RunPromptVersions } from '@/components/history/run-prompt-versions';
import { RunScores } from '@/components/history/run-scores';
import { runVersions } from '@/lib/prompt-versions/run-versions';

interface RunOutput {
  id: string;
  run_id: string;
  node_id: string;
  node_name: string | null;
  output: string | null;
}

interface RunDetail {
  id: string;
  name: string;
  started_at: number;
  finished_at: number | null;
  status: 'completed' | 'error' | 'cancelled';
  total_cost: number | null;
  node_count: number | null;
  workflow: string; // JSON string from DB
  outputs: RunOutput[];
  batch: { columns: string[]; resultColumns: ResultColumn[]; rows: RowResult[] } | null;
  compare: { lanes: CompareLane[] } | null;
  ratings: Rating[];
  scores?: StoredScore[];
}

interface RunDetailDrawerProps {
  runId: string | null;
  onClose: () => void;
  /** The preferred lane of a compare run was saved */
  onPreferredChange?: () => void;
}

const STATUS_COLOR: Record<string, string> = {
  completed: 'text-success',
  error: 'text-destructive',
  cancelled: 'text-warning',
};

/** The nodes of a saved workflow, or none when it cannot be read */
function savedNodes(workflow: string): Array<{ id: string; type?: string; data?: unknown }> {
  try {
    const nodes = JSON.parse(workflow)?.nodes;
    return Array.isArray(nodes) ? nodes.filter((node) => typeof node?.id === 'string') : [];
  } catch {
    return [];
  }
}

export function RunDetailDrawer({ runId, onClose, onPreferredChange }: RunDetailDrawerProps) {
  const [run, setRun] = useState<RunDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [workflowExpanded, setWorkflowExpanded] = useState(false);
  const [openOutputs, setOpenOutputs] = useState<Set<string>>(new Set());
  const router = useRouter();
  const replaceWorkflow = useWorkflowStore((s) => s.replaceWorkflow);

  useEffect(() => {
    if (!runId) {
      setRun(null);
      return;
    }
    setLoading(true);
    setWorkflowExpanded(false);
    setOpenOutputs(new Set());
    fetch(`/api/runs/${runId}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(setRun)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [runId]);

  const handleExport = () => {
    if (!run) return;
    const a = document.createElement('a');
    a.href = `/api/runs/${run.id}/export`;
    a.download = `run-${run.name}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleRestore = () => {
    if (!run) return;
    // Restores the workflow itself, without the states the run left on its nodes
    const workflow = parseWorkflowJSON(run.workflow);
    if (!workflow) {
      console.error('Failed to parse workflow JSON');
      return;
    }
    replaceWorkflow({ nodes: workflow.nodes, edges: workflow.edges, name: run.name });
    onClose();
    router.push('/');
  };

  const toggleOutput = (outputId: string) => {
    setOpenOutputs((prev) => {
      const next = new Set(prev);
      if (next.has(outputId)) next.delete(outputId);
      else next.add(outputId);
      return next;
    });
  };

  const isOpen = runId !== null;
  const batchScoreColumns = run?.batch ? savedScoreColumns(savedNodes(run.workflow), run.batch.rows) : [];

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40"
          onClick={onClose}
        />
      )}

      {/* Drawer panel */}
      <div
        className={`fixed top-0 right-0 h-full ${run?.batch || run?.compare ? 'w-[min(960px,92vw)]' : 'w-[480px]'} bg-card border-l border-border shadow-2xl shadow-black/60 z-50 overflow-y-auto transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-semibold text-foreground">{run?.name ?? '…'}</h2>
              {run && (
                <span className={`text-sm font-medium ${STATUS_COLOR[run.status] ?? ''}`}>
                  {run.status}
                </span>
              )}
            </div>
            <button onClick={onClose} aria-label="Close" className="flex size-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"><X className="size-4" /></button>
          </div>

          {loading && <div className="text-muted-foreground/70 text-sm">Loading…</div>}

          {run && !loading && (
            <>
              {/* Metadata */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Run ID</dt>
                <dd className="font-mono text-xs truncate text-foreground/80">{run.id}</dd>
                <dt className="text-muted-foreground">Started</dt>
                <dd className="text-foreground/80">{new Date(run.started_at).toLocaleString()}</dd>
                <dt className="text-muted-foreground">Duration</dt>
                <dd className="text-foreground/80">
                  {run.finished_at
                    ? `${((run.finished_at - run.started_at) / 1000).toFixed(1)}s`
                    : '—'}
                </dd>
                <dt className="text-muted-foreground">Cost</dt>
                <dd className="text-foreground/80">
                  {run.total_cost != null ? formatCost(run.total_cost) : '—'}
                </dd>
                <dt className="text-muted-foreground">Nodes</dt>
                <dd className="text-foreground/80">{run.node_count ?? '—'}</dd>
              </dl>

              {/* Rating and notes. A compare run is rated lane by lane, not as a whole */}
              {!run.compare && (
                <div>
                  <div className="eyebrow mb-2">Your rating</div>
                  <AnnotationBar
                    runId={run.id}
                    lane={WHOLE_RUN}
                    initial={run.ratings.find((r) => r.lane === WHOLE_RUN) ?? null}
                    showDownload
                  />
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-3">
                <button
                  onClick={handleExport}
                  className="flex-1 inline-flex h-8 items-center justify-center rounded-md border border-input px-3 text-[13px] font-medium text-foreground/90 transition-colors hover:bg-accent"
                >
                  Export JSON
                </button>
                <button
                  onClick={handleRestore}
                  className="flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/25%)] transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Restore Workflow
                </button>
              </div>

              {run.batch && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <div className="eyebrow">Rows ({run.batch.rows.length})</div>
                    <button
                      onClick={() => downloadBatchCsv(run.name, run.batch!.columns, run.batch!.resultColumns, run.batch!.rows, batchScoreColumns)}
                      className="inline-flex h-7 items-center rounded-md border border-input px-2.5 text-xs font-medium text-foreground/90 transition-colors hover:bg-accent"
                    >
                      Export CSV
                    </button>
                  </div>
                  <div className="max-h-[50vh] overflow-auto rounded-lg border">
                    <ResultsTable {...run.batch} scoreColumns={batchScoreColumns} />
                  </div>
                </div>
              )}

              {run.compare && (
                <CompareLanes
                  key={run.id}
                  runId={run.id}
                  lanes={run.compare.lanes}
                  ratings={run.ratings}
                  onPreferredChange={onPreferredChange}
                />
              )}

              {/* Not for a compare run: its lanes are one workflow run per model */}
              {!run.compare && <RunPromptVersions versions={runVersions(run.workflow)} />}

              {/* A batch shows its scores in its rows and a compare run in its lanes */}
              {!run.batch && !run.compare && <RunScores scores={run.scores ?? []} />}

              {/* Node outputs. Each lane of a compare run shows its own */}
              {!run.compare && run.outputs.length > 0 && (
                <div>
                  <div className="eyebrow mb-2">Node Outputs</div>
                  <div className="space-y-2">
                    {run.outputs.map((o) => (
                      <div key={o.id} className="border rounded-lg overflow-hidden">
                        <button
                          className="w-full text-left px-3 py-2 bg-muted/40 text-sm font-medium hover:bg-muted flex items-center justify-between"
                          onClick={() => toggleOutput(o.id)}
                        >
                          <span>{o.node_name ?? o.node_id}</span>
                          <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${openOutputs.has(o.id) ? 'rotate-180' : ''}`} />
                        </button>
                        {openOutputs.has(o.id) && (
                          <pre className="px-3 py-2 text-xs text-foreground/80 whitespace-pre-wrap bg-card max-h-48 overflow-y-auto">
                            {o.output ?? '(empty)'}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Workflow JSON */}
              <div>
                <button
                  className="eyebrow hover:text-foreground flex items-center gap-1"
                  onClick={() => setWorkflowExpanded((v) => !v)}
                >
                  Workflow JSON <ChevronDown className={`size-3 transition-transform ${workflowExpanded ? 'rotate-180' : ''}`} />
                </button>
                {workflowExpanded && (() => {
                  let pretty = run.workflow;
                  try { pretty = JSON.stringify(JSON.parse(run.workflow), null, 2); } catch { /* use raw */ }
                  return (
                    <pre className="mt-2 p-3 bg-muted/40 rounded-lg text-xs text-foreground/80 max-h-64 overflow-auto whitespace-pre-wrap">
                      {pretty}
                    </pre>
                  );
                })()}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
