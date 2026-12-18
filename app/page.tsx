"use client";
import { ReactFlowProvider } from "@xyflow/react";
import Header from "@/components/header";
import ViewPort from "@/components/viewport";
import Palette from "@/components/palette";
import PropertiesPanel from "@/components/properties";
import { RunPanel } from "@/components/run-panel";
import SettingsModal from "@/components/settings";
import { ErrorDialog } from "@/components/error-dialog";
import { HumanReviewModal } from "@/components/human-review-modal";
import { WelcomeDialog } from "@/components/welcome-dialog";
import { SaveTemplateModal } from "@/components/templates/save-template-modal";
import React, { useState } from "react";

import { exportJSON } from "@/lib/exportJSON";
import { importJSON } from "@/lib/importJSON";
import { stripRunState } from "@/lib/parseWorkflow";
import type { ExecutionStatus } from "@/lib/execution/parallel-runner";
import { runCompare } from '@/lib/execution/compare-runner';
import { CompareConsole } from '@/components/compare-console';
import { ObservabilityPanel } from '@/components/observability-panel';
import { useWorkflowStore } from "@/lib/store/workflow-store";

export default function App() {
  const {
    nodes,
    edges,
    setNodes,
    setEdges,
    errorRecoveryAction,
    compareControls,
    setCompareControls,
    setExecutionStatus,
    setLogs,
    setCurrentError,
    setRunStats,
    setStatsOpen,
    setCompareLogs,
    compareMode,
    compareProviders,
    compareLogs,
    runStats,
    statsOpen,
    settingsOpen,
    setSettingsOpen,
    currentError,
    workflowName,
    setWorkflowName,
    setSelectedId,
    reviewRequest,
    setReviewRequest,
    setReviewDecision,
    run: storeRun,
    pause: storePause,
    resume: storeResume,
    cancel: storeCancel,
  } = useWorkflowStore();

  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);

  const clearAll = () => {
    setNodes([]);
    setEdges([]);
    setLogs([]);
  };

  // Single runs: the store owns the status lifecycle (see `run` in workflow-store)
  const run = () => storeRun();

  const runCompareFn = async () => {
    // Fresh control objects per run, so cancelling one run can never affect the next
    const controls = compareProviders.map(() => ({ current: 'running' as ExecutionStatus }));
    setCompareControls(controls);
    setExecutionStatus('running');
    setCompareLogs(compareProviders.map(() => []));
    try {
      const compareStats = await runCompare(compareProviders, nodes, edges, setCompareLogs, controls);
      if (controls.every(ref => ref.current !== 'cancelled')) setRunStats(compareStats);
    } finally {
      // After a cancel the toolbar is already idle (and may belong to a newer run)
      if (controls.every(ref => ref.current !== 'cancelled')) {
        controls.forEach(ref => { ref.current = 'idle'; });
        setExecutionStatus('idle');
      }
    }
  };

  const pause = () => {
    if (compareMode) {
      compareControls.forEach(ref => { ref.current = 'paused'; });
      setExecutionStatus('paused');
    } else {
      storePause();
    }
  };

  const resume = () => {
    if (compareMode) {
      compareControls.forEach(ref => { ref.current = 'running'; });
      setExecutionStatus('running');
    } else {
      storeResume();
    }
  };

  const cancel = () => {
    if (compareControls.some(ref => ref.current === 'running' || ref.current === 'paused')) {
      // Each column stops at its next checkpoint; anything it logs after this is dropped
      compareControls.forEach(ref => { ref.current = 'cancelled'; });
      setCompareLogs(logs => logs.map(column => [...column, '🛑 Execution cancelled.']));
      setExecutionStatus('idle');
    }
    storeCancel();
    setRunStats(null);
    setStatsOpen(false);
  };

  const handleReviewDecision = (decision: 'approved' | 'rejected', editedContent?: string) => {
    setReviewDecision({ decision, editedContent });
    setReviewRequest(null);
  };

  const handleImport = async (file: File) => {
    const result = await importJSON(file);
    if (!result.ok) {
      setLogs(logs => [...logs, `❌ Could not import ${result.fileName}: ${result.error}`]);
      return;
    }
    const { nodes: importedNodes, edges: importedEdges, name } = result.workflow;
    setNodes(importedNodes);
    setEdges(importedEdges);
    setSelectedId(null);
    if (name) setWorkflowName(name);
    setLogs([`📂 Imported ${result.fileName} (${importedNodes.length} nodes, ${importedEdges.length} connections).`]);
  };

  const handleSaveTemplate = async (name: string, description: string) => {
    const body = {
      name,
      description: description || null,
      node_count: nodes.length,
      node_types: nodes.map((n) => n.type as string),
      // Templates are saved without the last run's state
      workflow: stripRunState({ nodes, edges }),
    };
    const res = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { error?: string }).error ?? 'Save failed');
    }
  };

  const handleErrorRetry = () => {
    errorRecoveryAction.current = 'retry';
    setCurrentError(null);
  };

  const handleErrorSkip = () => {
    errorRecoveryAction.current = 'skip';
    setCurrentError(null);
  };

  const handleErrorAbort = () => {
    errorRecoveryAction.current = 'abort';
    setCurrentError(null);
    cancel();
  };

  return (
    // Fills the viewport below the nav bar (h-10); the canvas row takes whatever
    // the header and console leave over.
    <div className="p-4 bg-slate-50 h-[calc(100dvh-2.5rem)] min-h-[600px]">
      <ReactFlowProvider>
        <div className="w-full h-full grid grid-cols-[260px_minmax(0,1fr)_320px] grid-rows-[auto_minmax(0,1fr)_auto] gap-4">
          <Header
            onRun={compareMode ? runCompareFn : run}
            onPause={pause}
            onResume={resume}
            onCancel={cancel}
            onClear={clearAll}
            onExport={() => exportJSON({ nodes, edges, name: workflowName })}
            onImport={handleImport}
            onSaveAsTemplate={() => setSaveTemplateOpen(true)}
          />
          <Palette />
          <div className="bg-white border rounded-2xl overflow-hidden min-h-0">
            <ViewPort />
          </div>
          <div className="bg-white border rounded-2xl p-3 space-y-3 min-h-0 overflow-y-auto">
            <div className="text-xs uppercase tracking-wide text-gray-500">Properties</div>
            <PropertiesPanel />
          </div>
          <div className="col-span-3 flex flex-col min-w-0">
            <ObservabilityPanel
              stats={runStats ?? []}
              isOpen={statsOpen && runStats !== null}
              onClose={() => setStatsOpen(false)}
            />
            {compareMode ? (
              <div className="h-56 bg-white border rounded-2xl overflow-hidden text-gray-900">
                <CompareConsole
                  providers={compareProviders}
                  logs={compareLogs}
                  onClear={() => setCompareLogs(compareProviders.map(() => []))}
                />
              </div>
            ) : (
              <RunPanel />
            )}
          </div>
        </div>

        <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
        <WelcomeDialog />
        <ErrorDialog
          open={currentError !== null}
          onOpenChange={(open) => !open && setCurrentError(null)}
          nodeName={currentError?.nodeName || ''}
          errorMessage={currentError?.message || ''}
          onRetry={handleErrorRetry}
          onSkip={handleErrorSkip}
          onAbort={handleErrorAbort}
        />
        {/* Mounted per request so each reviewer starts from a clean editor */}
        {reviewRequest && (
          <HumanReviewModal
            open
            reviewerLabel={reviewRequest.reviewerLabel}
            nodeName={reviewRequest.nodeName}
            instructions={reviewRequest.instructions}
            content={reviewRequest.content}
            mode={reviewRequest.mode}
            onDecision={handleReviewDecision}
          />
        )}
        <SaveTemplateModal
          open={saveTemplateOpen}
          defaultName={workflowName || 'My Workflow'}
          onSave={handleSaveTemplate}
          onClose={() => setSaveTemplateOpen(false)}
        />
      </ReactFlowProvider>
    </div>
  );
}
