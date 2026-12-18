"use client";

import React, { useState } from "react";
import { ChevronDown, Database, Download, GitFork, UserCheck, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AuditLog, AuditEntry } from "@/lib/execution/audit-log";

interface AuditTrailProps {
  auditLog: AuditLog | null;
}

const TYPE_ICONS: Record<AuditEntry["type"], LucideIcon> = {
  "human-review": UserCheck,
  "router-decision": GitFork,
  "memory-write": Database,
};

const DECISION_COLORS: Record<NonNullable<AuditEntry["decision"]>, string> = {
  approved: "text-success",
  rejected: "text-destructive",
  edited: "text-warning",
};

function formatTime(timestamp: number): string {
  const d = new Date(timestamp);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function EntryRow({ entry }: { entry: AuditEntry }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = TYPE_ICONS[entry.type];
  const hasContent = entry.beforeContent !== undefined || entry.afterContent !== undefined;

  return (
    <div className="border border-border rounded-md overflow-hidden bg-card">
      <button
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted/40 transition-colors"
        onClick={() => hasContent && setExpanded((e) => !e)}
        disabled={!hasContent}
      >
        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="text-muted-foreground text-xs font-mono shrink-0">{formatTime(entry.timestamp)}</span>
        <span className="text-foreground text-xs font-medium truncate flex-1">{entry.nodeName}</span>
        {entry.decision && (
          <span
            className={`text-xs font-semibold uppercase tracking-wide shrink-0 ${DECISION_COLORS[entry.decision]}`}
          >
            {entry.decision}
          </span>
        )}
        {!entry.decision && (
          <span className="text-xs text-muted-foreground shrink-0 capitalize">{entry.type.replace("-", " ")}</span>
        )}
        {hasContent && (
          <ChevronDown className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
        )}
      </button>

      {expanded && hasContent && (
        <div className="px-3 pb-3 space-y-2 bg-muted/40 border-t border-border">
          {entry.beforeContent !== undefined && (
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wide mt-2 mb-1">Before</div>
              <pre className="text-xs text-foreground/80 bg-muted rounded p-2 overflow-auto max-h-32 whitespace-pre-wrap break-words">
                {entry.beforeContent || <span className="text-muted-foreground italic">empty</span>}
              </pre>
            </div>
          )}
          {entry.afterContent !== undefined && (
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wide mb-1">After</div>
              <pre className="text-xs text-foreground/80 bg-muted rounded p-2 overflow-auto max-h-32 whitespace-pre-wrap break-words">
                {entry.afterContent || <span className="text-muted-foreground italic">empty</span>}
              </pre>
            </div>
          )}
          {entry.reviewer && (
            <div className="text-xs text-muted-foreground">
              Reviewer: <span className="text-foreground/80">{entry.reviewer}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AuditTrail({ auditLog }: AuditTrailProps) {
  const [search, setSearch] = useState("");

  const entries = auditLog ? auditLog.getEntries() : [];

  const filtered = entries
    .slice()
    .reverse()
    .filter((entry) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        entry.nodeName.toLowerCase().includes(q) ||
        entry.type.toLowerCase().includes(q)
      );
    });

  const handleExport = () => {
    if (!auditLog) return;
    const blob = new Blob([auditLog.exportJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-trail-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col text-xs overflow-hidden">
      {/* Filter and export */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border shrink-0">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by node name or type..."
          className="field h-7 max-w-72 text-xs"
        />
        <span className="font-mono text-[11px] text-muted-foreground">
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </span>
        <Button
          onClick={handleExport}
          disabled={entries.length === 0}
          variant="outline"
          size="sm"
          className="ml-auto"
        >
          <Download /> Export JSON
        </Button>
      </div>

      {/* Timeline */}
      <div className="flex-1 overflow-auto px-3 py-2 space-y-1.5">
        {entries.length === 0 ? (
          <div className="text-muted-foreground text-center mt-6">
            No audit entries yet. Run a workflow with human-review or router nodes.
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-muted-foreground text-center mt-6">
            No entries match your filter.
          </div>
        ) : (
          filtered.map((entry) => <EntryRow key={entry.id} entry={entry} />)
        )}
      </div>
    </div>
  );
}

export default AuditTrail;
