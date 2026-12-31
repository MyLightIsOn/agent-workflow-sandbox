"use client";
import { ReactFlowProvider } from "@xyflow/react";
import Header from "@/components/header";
import ViewPort from "@/components/viewport";
import Palette from "@/components/palette";
import PropertiesPanel from "@/components/properties";
import { RunPanel } from "@/components/run-panel";
import SettingsModal from "@/components/settings";
import { ErrorDialog } from "@/components/error-dialog";
import { LiveConfirmDialog } from "@/components/live-confirm-dialog";
import { HumanReviewModal } from "@/components/human-review-modal";
import { WelcomeDialog } from "@/components/welcome-dialog";
import { SaveTemplateModal } from "@/components/templates/save-template-modal";
import React, { useState } from "react";

import { exportJSON } from "@/lib/exportJSON";
import { importJSON } from "@/lib/importJSON";
import { stripRunState } from "@/lib/parseWorkflow";
import { CompareConsole } from '@/components/compare-console';
import { ObservabilityPanel } from '@/components/observability-panel';
import { compareColumns, useWorkflowStore } from "@/lib/store/workflow-store";
import { cancelCompareRun, pauseCompareRun, resumeCompareRun, startCompareRun } from "@/lib/store/compare-run";
import { WorkflowHistory } from "@/components/workflow-history";

export default function App() {
  const {
    nodes,
    edges,
    replaceWorkflow,
    errorRecoveryAction,
    setLogs,
    setCurrentError,
    setRunStats,
    setStatsOpen,
    setCompareLogs,
    compareMode,
    compareProviders,
    versionCompare,
    versionRun,
    compareLogs,
    runStats,
    statsOpen,
    settingsOpen,
    setSettingsOpen,
    currentError,
    workflowName,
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
    // Clear empties the workflow that is open; it stays the same saved workflow
    replaceWorkflow({ nodes: [], edges: [], id: useWorkflowStore.getState().workflowId ?? undefined });
  };

  // Single runs: the store owns the status lifecycle (see `run` in workflow-store)
  const run = () => storeRun();

  // Compare runs live in lib/store/compare-run. Only one kind of run is ever
  // active, and each of these does nothing for the kind that is not.
  const pause = () => {
    pauseCompareRun();
    storePause();
  };

  const resume = () => {
    resumeCompareRun();
    storeResume();
  };

  const cancel = () => {
    cancelCompareRun();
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
    replaceWorkflow({ nodes: importedNodes, edges: importedEdges, name });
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

  // The models, or two versions of one agent's prompt
  const columns = compareColumns({ nodes, versionCompare, versionRun, compareMode, compareProviders });

  return (
    // Fills the viewport below the nav bar (h-12): toolbar, then palette | canvas |
    // properties, then the run output docked at the bottom.
    <div className="flex h-[calc(100dvh-3rem)] min-h-[560px] flex-col bg-background">
      <ReactFlowProvider>
        <WorkflowHistory />
        <Header
          onRun={compareMode ? startCompareRun : run}
          onPause={pause}
          onResume={resume}
          onCancel={cancel}
          onClear={clearAll}
          onExport={() => exportJSON({ nodes, edges, name: workflowName })}
          onImport={handleImport}
          onSaveAsTemplate={() => setSaveTemplateOpen(true)}
        />
        <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)_320px]">
          <Palette />
          <main className="min-h-0 overflow-hidden">
            <ViewPort />
          </main>
          <aside className="flex min-h-0 flex-col border-l border-border bg-card">
            <PropertiesPanel />
          </aside>
        </div>
        <div className="shrink-0 min-w-0 border-t border-border bg-card">
          <ObservabilityPanel
            stats={runStats ?? []}
            isOpen={statsOpen && runStats !== null}
            onClose={() => setStatsOpen(false)}
          />
          {compareMode ? (
            <div className="h-60 overflow-hidden">
              <CompareConsole
                providers={columns}
                logs={compareLogs}
                onClear={() => setCompareLogs(columns.map(() => []))}
              />
            </div>
          ) : (
            <RunPanel />
          )}
        </div>

        <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
        <WelcomeDialog />
        <LiveConfirmDialog />
        <ErrorDialog
          open={currentError !== null}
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
