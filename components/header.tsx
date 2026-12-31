'use client';
import React from "react";
import Toolbar from "./toolbar";
import { CompareControls } from "./toolbar/compare-controls";
import { VersionCompareBar } from "./toolbar/version-compare-bar";
import { WorkflowMenu } from "./workflow-menu";
import { activeVersionCompare, modelCallMode, useWorkflowStore } from "@/lib/store/workflow-store";
import { getWorkflowHistory } from "@/lib/store/history-instance";

function Header({
  onRun,
  onPause,
  onResume,
  onCancel,
  onClear,
  onExport,
  onImport,
  onSaveAsTemplate,
}: {
  onRun: () => void | Promise<void>;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onClear: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onSaveAsTemplate: () => void;
}) {
  const executionStatus = useWorkflowStore(s => s.executionStatus);
  const compareMode = useWorkflowStore(s => s.compareMode);
  const compareProviders = useWorkflowStore(s => s.compareProviders);
  const runStats = useWorkflowStore(s => s.runStats);
  const statsOpen = useWorkflowStore(s => s.statsOpen);
  const nodes = useWorkflowStore(s => s.nodes);
  const workflowName = useWorkflowStore(s => s.workflowName);
  const setWorkflowName = useWorkflowStore(s => s.setWorkflowName);
  const saveError = useWorkflowStore(s => s.saveError);
  const setCompareMode = useWorkflowStore(s => s.setCompareMode);
  const setCompareProviders = useWorkflowStore(s => s.setCompareProviders);
  const setCompareLogs = useWorkflowStore(s => s.setCompareLogs);
  const compareControls = useWorkflowStore(s => s.compareControls);
  const versionCompare = useWorkflowStore(s => s.versionCompare);
  const versionRun = useWorkflowStore(s => s.versionRun);
  const setVersionCompare = useWorkflowStore(s => s.setVersionCompare);
  const setStatsOpen = useWorkflowStore(s => s.setStatsOpen);
  const setSettingsOpen = useWorkflowStore(s => s.setSettingsOpen);
  const setAgentsMode = useWorkflowStore(s => s.setAgentsMode);
  const requestLive = useWorkflowStore(s => s.requestLive);
  const canUndo = useWorkflowStore(s => s.canUndo);
  const canRedo = useWorkflowStore(s => s.canRedo);

  // One switch for everything that calls a model (agents and LLM judges):
  // 'mixed' when they differ, null when nothing does
  const agentModes = new Set(
    nodes.map(modelCallMode).filter((mode): mode is 'mock' | 'live' => mode !== null),
  );
  const agentsMode = agentModes.size === 0 ? null : agentModes.size > 1 ? 'mixed' : [...agentModes][0];

  const handleToggleCompare = () => {
    setCompareMode(!compareMode);
    setCompareLogs(compareProviders.map(() => []));
  };

  const handleChangeCompareProviders = (ps: typeof compareProviders) => {
    setCompareProviders(ps);
    while (compareControls.length < ps.length) compareControls.push({ current: 'idle' });
    compareControls.splice(ps.length);
    setCompareLogs(ps.map(() => []));
  };

  // Not null while Compare runs two versions of one agent's prompt in place of the model list
  const versionPair = activeVersionCompare({ nodes, versionCompare, versionRun, compareMode });

  const edgeCount = useWorkflowStore(s => s.edges.length);
  const isRunning = executionStatus === 'running';
  const isPaused = executionStatus === 'paused';

  return (
    <div className="shrink-0 border-b border-border bg-card">
      <div className="flex h-12 items-center gap-3 px-3">
        <input
          type="text"
          value={workflowName}
          onChange={(e) => setWorkflowName(e.target.value)}
          placeholder="Untitled"
          className="h-8 w-56 min-w-0 truncate rounded-md border border-transparent bg-transparent px-2 text-[15px] font-semibold tracking-tight text-foreground outline-none transition-colors hover:border-input focus:border-primary/60 focus:bg-background/60"
          aria-label="Workflow name"
        />
        <div className="-ml-2">
          <WorkflowMenu />
        </div>
        {saveError && (
          <span
            className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning whitespace-nowrap"
            title={`This workflow could not be saved in the browser: ${saveError}`}
          >
            Not saved
          </span>
        )}
        {isRunning || isPaused ? (
          <span
            className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isRunning ? 'bg-primary/15 text-primary' : 'bg-warning/15 text-warning'
            }`}
          >
            <span className={`size-1.5 rounded-full bg-current ${isRunning ? 'animate-pulse' : ''}`} />
            {isRunning ? 'Running' : 'Paused'}
          </span>
        ) : (
          <span className="font-mono text-[11px] text-muted-foreground/80 whitespace-nowrap">
            {nodes.length} {nodes.length === 1 ? 'node' : 'nodes'} · {edgeCount} {edgeCount === 1 ? 'edge' : 'edges'}
          </span>
        )}
        <div className="ml-auto">
          <Toolbar
            onRun={onRun}
            onPause={onPause}
            onResume={onResume}
            onCancel={onCancel}
            executionStatus={executionStatus}
            onUndo={() => getWorkflowHistory().undo()}
            onRedo={() => getWorkflowHistory().redo()}
            canUndo={canUndo}
            canRedo={canRedo}
            onClear={onClear}
            onExport={onExport}
            onImport={onImport}
            onSaveAsTemplate={onSaveAsTemplate}
            canSaveAsTemplate={nodes.length > 0}
            onSettings={() => setSettingsOpen(true)}
            compareMode={compareMode}
            onToggleCompare={handleToggleCompare}
            statsAvailable={runStats !== null}
            onStatsToggle={() => setStatsOpen(!statsOpen)}
            agentsMode={agentsMode}
            onAgentsModeChange={(mode) => (mode === 'live' ? requestLive() : setAgentsMode('mock'))}
          />
        </div>
      </div>
      {compareMode && (
        <div className="flex items-center gap-3 border-t border-border px-5 py-2">
          {versionCompare ? (
            <>
              <span className="eyebrow">Compare versions</span>
              <VersionCompareBar
                pair={versionPair}
                running={isRunning || isPaused}
                onRunAgain={onRun}
                onModels={() => setVersionCompare(null)}
              />
            </>
          ) : (
            <>
              <span className="eyebrow">Compare models</span>
              <CompareControls providers={compareProviders} onChange={handleChangeCompareProviders} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default Header;
