'use client';
import React, { useState } from 'react';
import Console from '@/components/console';
import { MemoryInspector } from '@/components/memory-inspector';
import { AuditTrail } from '@/components/audit-trail';
import { useWorkflowStore } from '@/lib/store/workflow-store';

type Tab = 'console' | 'memory' | 'audit';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'console', label: 'Console' },
  { id: 'memory', label: 'Memory' },
  { id: 'audit', label: 'Audit trail' },
];

/**
 * Bottom panel of the editor for single runs: the console, plus what the
 * current (or last) run stored in memory and recorded in its audit log.
 */
export function RunPanel() {
  const [tab, setTab] = useState<Tab>('console');
  const runMemory = useWorkflowStore(s => s.runMemory);
  const runAuditLog = useWorkflowStore(s => s.runAuditLog);
  const isExecuting = useWorkflowStore(s => s.executionStatus !== 'idle');
  // The audit log is a plain object; re-render as the run logs progress
  const logCount = useWorkflowStore(s => s.logs.length);
  const auditCount = runAuditLog?.getEntries().length ?? 0;
  const memoryCount = runMemory ? Object.keys(runMemory.getAll()).length : 0;
  const counts: Record<Tab, number> = { console: 0, memory: memoryCount, audit: auditCount };

  return (
    <div className="flex flex-col gap-1.5" data-log-count={logCount}>
      <div className="flex items-center gap-1" role="tablist" aria-label="Run output">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
              tab === id
                ? 'bg-indigo-100 text-indigo-700 font-medium'
                : 'text-gray-600 hover:bg-gray-200 hover:text-gray-900'
            }`}
          >
            {label}
            {counts[id] > 0 && <span className="ml-1 text-gray-500">({counts[id]})</span>}
          </button>
        ))}
      </div>

      <div className="h-44" role="tabpanel">
        {tab === 'console' && <Console />}
        {tab === 'memory' && <MemoryInspector workflowMemory={runMemory} isExecuting={isExecuting} />}
        {tab === 'audit' && <AuditTrail auditLog={runAuditLog} />}
      </div>
    </div>
  );
}
