import React, { useRef } from "react";
import {
  Activity, BookmarkPlus, Columns2, Download, Pause, Play, Settings, Square, Trash2, Upload,
} from "lucide-react";
import { Button } from "../ui/button";
import type { ExecutionStatus } from "@/lib/execution/parallel-runner";

function Divider() {
  return <div className="mx-1 h-5 w-px bg-border" aria-hidden="true" />;
}

function ToolBar({
  onRun,
  onPause,
  onResume,
  onCancel,
  executionStatus,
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
}: {
  onRun: () => void | Promise<void>;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  executionStatus: ExecutionStatus;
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
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const isRunning = executionStatus === 'running';
  const isPaused = executionStatus === 'paused';
  const isIdle = executionStatus === 'idle' || executionStatus === 'cancelled';

  return (
    <div className="flex items-center gap-0.5">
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
      <Button
        variant="ghost"
        onClick={onSaveAsTemplate}
        disabled={!canSaveAsTemplate}
        title={canSaveAsTemplate ? 'Save current workflow as a template' : 'Add nodes to the canvas first'}
      >
        <BookmarkPlus /> Save as Template
      </Button>
      <Button variant="ghost" onClick={onClear} title="Remove every node from the canvas">
        <Trash2 /> Clear
      </Button>

      <Divider />

      {/* Views */}
      <Button
        variant="ghost"
        onClick={onToggleCompare}
        aria-pressed={compareMode}
        className={compareMode ? 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary' : ''}
        title="Run the same workflow against several models side by side"
      >
        <Columns2 /> Compare
      </Button>
      <Button variant="ghost" disabled={!statsAvailable} onClick={onStatsToggle} title="Run stats">
        <Activity /> Stats
      </Button>
      <Button variant="ghost" size="icon" onClick={onSettings} title="Settings" aria-label="Settings">
        <Settings />
      </Button>

      <Divider />

      {/* Run controls */}
      <div className="flex items-center gap-1.5 pl-1">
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
          <Button onClick={onRun} className="min-w-[88px]">
            <Play className="fill-current" /> Run
          </Button>
        )}
      </div>
    </div>
  );
}

export default ToolBar;
