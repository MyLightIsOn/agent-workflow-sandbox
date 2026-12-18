"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { MemoryManager, MemoryChange } from "@/lib/execution/memory-manager";

interface MemoryInspectorProps {
  workflowMemory: MemoryManager | null;
  isExecuting: boolean;
}

type ViewMode = "values" | "history";

function formatValue(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  if (typeof value === "string") {
    return value.length > 80 ? value.slice(0, 80) + "…" : value;
  }
  const json = JSON.stringify(value);
  return json.length > 80 ? json.slice(0, 80) + "…" : json;
}

function getType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function MemoryInspector({
  workflowMemory,
  isExecuting,
}: MemoryInspectorProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("values");
  const [search, setSearch] = useState("");
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [history, setHistory] = useState<MemoryChange[]>([]);
  const [recentlyChanged, setRecentlyChanged] = useState<Set<string>>(
    new Set()
  );
  const highlightTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const highlightKey = useCallback((key: string) => {
    setRecentlyChanged((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

    // Clear any existing timer for this key
    const existing = highlightTimers.current.get(key);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      setRecentlyChanged((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      highlightTimers.current.delete(key);
    }, 2000);

    highlightTimers.current.set(key, timer);
  }, []);

  const refreshData = useCallback(() => {
    if (!workflowMemory) {
      setValues({});
      setHistory([]);
      return;
    }
    const newValues = workflowMemory.getAll();
    setValues((prev) => {
      // Detect changed keys
      const allKeys = new Set([
        ...Object.keys(prev),
        ...Object.keys(newValues),
      ]);
      for (const key of allKeys) {
        const prevVal = JSON.stringify(prev[key]);
        const newVal = JSON.stringify(newValues[key]);
        if (prevVal !== newVal) {
          highlightKey(key);
        }
      }
      return newValues;
    });
    setHistory(workflowMemory.getHistory());
  }, [workflowMemory, highlightKey]);

  // Subscribe to changes via onChange listener when not executing (passive updates)
  useEffect(() => {
    if (!workflowMemory) {
      setValues({});
      setHistory([]);
      return;
    }

    // Initial load
    setValues(workflowMemory.getAll());
    setHistory(workflowMemory.getHistory());

    const unsubscribe = workflowMemory.onChange((change) => {
      highlightKey(change.key);
      setValues(workflowMemory.getAll());
      setHistory(workflowMemory.getHistory());
    });

    return () => {
      unsubscribe();
    };
  }, [workflowMemory, highlightKey]);

  // Polling when executing for extra safety
  useEffect(() => {
    if (!isExecuting || !workflowMemory) return;

    const interval = setInterval(() => {
      refreshData();
    }, 150);

    return () => clearInterval(interval);
  }, [isExecuting, workflowMemory, refreshData]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      for (const timer of highlightTimers.current.values()) {
        clearTimeout(timer);
      }
    };
  }, []);

  const handleClear = () => {
    workflowMemory?.clear();
    setValues({});
    setHistory([]);
    setRecentlyChanged(new Set());
  };

  const filteredKeys = Object.keys(values).filter((key) =>
    search === "" ? true : key.toLowerCase().includes(search.toLowerCase())
  );

  const filteredHistory = history
    .slice()
    .reverse()
    .filter((entry) =>
      search === ""
        ? true
        : entry.key.toLowerCase().includes(search.toLowerCase())
    );

  return (
    <div className="flex flex-col text-xs text-foreground overflow-hidden h-full">
      {/* Filter, view switch and clear */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border shrink-0">
        <input
          type="text"
          placeholder="Filter keys…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="field h-7 max-w-72 text-xs"
        />
        <div className="ml-auto flex h-7 items-center rounded-md border border-input p-0.5">
          {(["values", "history"] as const).map((mode) => (
            <button
              key={mode}
              aria-pressed={viewMode === mode}
              className={`h-full rounded px-2.5 text-xs capitalize transition-colors ${
                viewMode === mode
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setViewMode(mode)}
            >
              {mode}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={handleClear}>
          Clear
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        {viewMode === "values" ? (
          filteredKeys.length === 0 ? (
            <div className="p-6 text-muted-foreground text-center">
              {Object.keys(values).length === 0
                ? "No memory values set yet."
                : "No keys match your filter."}
            </div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left text-[11px]">
                  <th className="px-3 py-1.5 font-medium w-1/3">Key</th>
                  <th className="px-3 py-1.5 font-medium w-1/6">Type</th>
                  <th className="px-3 py-1.5 font-medium">Value</th>
                </tr>
              </thead>
              <tbody>
                {filteredKeys.map((key) => {
                  const value = values[key];
                  const highlighted = recentlyChanged.has(key);
                  return (
                    <tr
                      key={key}
                      className={`border-b border-border transition-colors duration-300 ${
                        highlighted ? "bg-warning/15" : "hover:bg-muted/40"
                      }`}
                    >
                      <td className="px-3 py-1.5 font-mono text-info break-all">
                        {key}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground">
                        {getType(value)}
                      </td>
                      <td className="px-3 py-1.5 text-foreground/80 break-all">
                        {formatValue(value)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : filteredHistory.length === 0 ? (
          <div className="p-6 text-muted-foreground text-center">
            {history.length === 0
              ? "No history recorded yet."
              : "No history entries match your filter."}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredHistory.map((entry) => (
              <div key={`${entry.timestamp}-${entry.key}`} className="px-3 py-2 hover:bg-muted/40">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-muted-foreground">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                  <span className="font-mono text-info">{entry.key}</span>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                      entry.operation === "set"
                        ? "bg-success/15 text-success"
                        : "bg-destructive/15 text-destructive"
                    }`}
                  >
                    {entry.operation}
                  </span>
                </div>
                <div className="flex gap-3 mt-1 text-xs">
                  {entry.operation === "set" && (
                    <>
                      {entry.oldValue !== undefined && (
                        <span className="text-destructive">
                          <span className="text-muted-foreground">old: </span>
                          {formatValue(entry.oldValue)}
                        </span>
                      )}
                      <span className="text-success">
                        <span className="text-muted-foreground">new: </span>
                        {formatValue(entry.newValue)}
                      </span>
                    </>
                  )}
                  {entry.operation === "delete" && (
                    <span className="text-destructive">
                      <span className="text-muted-foreground">was: </span>
                      {formatValue(entry.oldValue)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
