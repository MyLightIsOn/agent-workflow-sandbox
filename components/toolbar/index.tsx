import React, { useRef } from "react";
import {
  Activity, BookmarkPlus, Columns2, Download, Pause, Play, Redo2, Settings, Square, Trash2, Undo2, Upload,
} from "lucide-react";
import { Button } from "../ui/button";
import type { ExecutionStatus } from "@/lib/execution/parallel-runner";
import { isDemo } from "@/lib/demo";
import { useWorkflowStore } from "@/lib/store/workflow-store";

function Divider() {
  return <div className="mx-1 h-5 w-px bg-border" aria-hidden="true" />;
}

function ToolBar({
  onRun,
  onPause,
  onResume,
  onCancel,
  executionStatus,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onClear,
  onExport,
  onImport,
  onSaveAsTemplate,
  canSaveAsTemplate,
  onSettings,
  compareMode,
  onToggleCompare,
  statsAvailable,
  onStatsToggle,
  agentsMode,
  onAgentsModeChange,
}: {
  onRun: () => void | Promise<void>;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  executionStatus: ExecutionStatus;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onClear: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onSaveAsTemplate: () => void;
  canSaveAsTemplate: boolean;
  onSettings: () => void;
  compareMode: boolean;
  onToggleCompare: () => void;
  statsAvailable: boolean;
  onStatsToggle: () => void;
  /** Mode of the workflow's agents: 'mixed' when they differ, null when there are none */
  agentsMode: 'mock' | 'live' | 'mixed' | null;
  onAgentsModeChange: (mode: 'mock' | 'live') => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const isRunning = executionStatus === 'running';
  const isPaused = executionStatus === 'paused';
  const isIdle = executionStatus === 'idle' || executionStatus === 'cancelled';
  // The demo runs in mock mode only and keeps nothing on the server
  const demo = isDemo();
  const batchActive = useWorkflowStore((s) => s.batchActive);

  return (
    <div className="flex items-center gap-0.5">
      {/* History: not during a run, which works from the graph it started with */}
      <Button
        variant="ghost"
        size="icon"
        onClick={onUndo}
        disabled={!canUndo || !isIdle}
        title="Undo (Ctrl/Cmd+Z)"
        aria-label="Undo"
      >
        <Undo2 />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={onRedo}
        disabled={!canRedo || !isIdle}
        title="Redo (Shift+Ctrl/Cmd+Z)"
        aria-label="Redo"
      >
        <Redo2 />
      </Button>

      <Divider />

      {/* File actions */}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Clear the input so choosing the same file again still fires onChange
          e.target.value = '';
          if (file) onImport(file);
        }}
      />
      <Button variant="ghost" onClick={() => fileRef.current?.click()}>
        <Upload /> Import JSON
      </Button>
      <Button variant="ghost" onClick={onExport}>
        <Download /> Export JSON
      </Button>
      {!demo && (
        <Button
          variant="ghost"
          onClick={onSaveAsTemplate}
          disabled={!canSaveAsTemplate}
          title={canSaveAsTemplate ? 'Save current workflow as a template' : 'Add nodes to the canvas first'}
        >
          <BookmarkPlus /> Save as Template
        </Button>
      )}
      <Button variant="ghost" onClick={onClear} title="Remove every node from the canvas">
        <Trash2 /> Clear
      </Button>

      <Divider />

      {/* Views */}
      {!demo && (
        <Button
          variant="ghost"
          onClick={onToggleCompare}
          disabled={batchActive}
          aria-pressed={compareMode}
          className={compareMode ? 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary' : ''}
          title="Run the same workflow against several models side by side"
        >
          <Columns2 /> Compare
        </Button>
      )}
      <Button variant="ghost" disabled={!statsAvailable} onClick={onStatsToggle} title="Run stats">
        <Activity /> Stats
      </Button>
      {!demo && (
        <Button variant="ghost" size="icon" onClick={onSettings} title="Settings" aria-label="Settings">
          <Settings />
        </Button>
      )}

      <Divider />

      {/* Run controls */}
      <div className="flex items-center gap-1.5 pl-1">
        {agentsMode && !demo && (
          <div
            role="radiogroup"
            aria-label="Mode for all agents"
            title={agentsMode === 'mixed'
              ? 'Some agents or LLM judges are live and some are mock. Choose one to set them all.'
              : 'Sets every agent and LLM judge in the workflow. Live calls the provider APIs and costs money.'}
            className="grid h-8 grid-cols-2 rounded-md border border-input p-0.5"
          >
            {(['mock', 'live'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={agentsMode === m}
                disabled={!isIdle}
                onClick={() => onAgentsModeChange(m)}
                className={`rounded px-2.5 text-xs font-medium capitalize transition-colors disabled:opacity-50 ${
                  agentsMode === m
                    ? m === 'live' ? 'bg-success/15 text-success' : 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        )}
        {(isRunning || isPaused) && (
          <Button variant="destructive" onClick={onCancel}>
            <Square className="fill-current size-3!" /> Cancel
          </Button>
        )}
        {isRunning && (
          <Button variant="outline" onClick={onPause} className="min-w-[88px]">
            <Pause /> Pause
          </Button>
        )}
        {isPaused && (
          <Button onClick={onResume} className="min-w-[88px]">
            <Play className="fill-current" /> Resume
          </Button>
        )}
        {isIdle && (
          <Button
            onClick={onRun}
            disabled={batchActive}
            title={batchActive ? 'A batch is running' : undefined}
            className="min-w-[88px]"
          >
            <Play className="fill-current" /> Run
          </Button>
        )}
      </div>
    </div>
  );
}

export default ToolBar;
