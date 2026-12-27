'use client';
import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import Console from '@/components/console';
import { MemoryInspector } from '@/components/memory-inspector';
import { AuditTrail } from '@/components/audit-trail';
import { useWorkflowStore } from '@/lib/store/workflow-store';
import { BatchPanel } from '@/components/batch/batch-panel';
import { useBatchStore } from '@/lib/store/batch-store';
import { isDemo } from '@/lib/demo';

type Tab = 'console' | 'memory' | 'audit' | 'batch';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'console', label: 'Console' },
  { id: 'memory', label: 'Memory' },
  { id: 'audit', label: 'Audit trail' },
  // The demo runs no batches
  ...(isDemo() ? [] : [{ id: 'batch' as const, label: 'Batch' }]),
];

/**
 * Bottom panel of the editor for single runs: the console, plus what the
 * current (or last) run stored in memory and recorded in its audit log.
 */
export function RunPanel() {
  const [tab, setTab] = useState<Tab>('console');
  const [collapsed, setCollapsed] = useState(false);
  const runMemory = useWorkflowStore(s => s.runMemory);
  const runAuditLog = useWorkflowStore(s => s.runAuditLog);
  const isExecuting = useWorkflowStore(s => s.executionStatus !== 'idle');
  const setLogs = useWorkflowStore(s => s.setLogs);
  const consoleMarkdown = useWorkflowStore(s => s.consoleMarkdown);
  const setConsoleMarkdown = useWorkflowStore(s => s.setConsoleMarkdown);
  // The audit log is a plain object; re-render as the run logs progress
  const logCount = useWorkflowStore(s => s.logs.length);
  const auditCount = runAuditLog?.getEntries().length ?? 0;
  const memoryCount = runMemory ? Object.keys(runMemory.getAll()).length : 0;
  const counts: Record<Tab, number> = { console: 0, memory: memoryCount, audit: auditCount, batch: 0 };
  const batchProgress = useBatchStore(s => s.status === 'running'
    ? ` ${s.rows.filter(r => r.status !== 'not-run' && r.status !== 'running').length}/${s.rows.length}`
    : '');

  return (
    <div className="flex flex-col" data-log-count={logCount}>
      <div className="flex h-9 shrink-0 items-center gap-1 px-2">
        <div className="flex h-full items-center" role="tablist" aria-label="Run output">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => { setTab(id); setCollapsed(false); }}
              className={`relative flex h-full items-center gap-1.5 px-2.5 text-xs transition-colors ${
                tab === id
                  ? 'text-foreground font-medium after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}{id === 'batch' ? batchProgress : ''}
              {counts[id] > 0 && (
                <span className="rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">{counts[id]}</span>
              )}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1">
          {tab === 'console' && !collapsed && (
            <button
              onClick={() => setConsoleMarkdown(!consoleMarkdown)}
              aria-pressed={consoleMarkdown}
              title={consoleMarkdown
                ? 'Model output written in markdown is rendered. Click to show the exact text.'
                : 'Showing the exact text. Click to render markdown in model output.'}
              className={`rounded px-2 py-1 text-xs transition-colors hover:bg-accent ${
                consoleMarkdown ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Markdown: {consoleMarkdown ? 'on' : 'off'}
            </button>
          )}
          {tab === 'console' && !collapsed && (
            <button
              onClick={() => setLogs([])}
              className="rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              Clear
            </button>
          )}
          <button
            onClick={() => setCollapsed(c => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Show run output' : 'Hide run output'}
            title={collapsed ? 'Show panel' : 'Hide panel'}
            className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ChevronDown className={`size-4 transition-transform ${collapsed ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="h-48 border-t border-border bg-background/50" role="tabpanel">
          {tab === 'console' && <Console />}
          {tab === 'memory' && <MemoryInspector workflowMemory={runMemory} isExecuting={isExecuting} />}
          {tab === 'audit' && <AuditTrail auditLog={runAuditLog} />}
          {tab === 'batch' && <BatchPanel />}
        </div>
      )}
    </div>
  );
}
