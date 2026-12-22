'use client';

import React from 'react';
import { AlertCircle } from 'lucide-react';

interface ErrorDialogProps {
  open: boolean;
  nodeName: string;
  errorMessage: string;
  onRetry: () => void;
  onSkip: () => void;
  onAbort: () => void;
}

export function ErrorDialog({
  open,
  nodeName,
  errorMessage,
  onRetry,
  onSkip,
  onAbort,
}: ErrorDialogProps) {
  if (!open) return null;

  // Not a modal: the run waits here, and the canvas and properties panel stay
  // usable, so the failed node can be fixed before Retry. It sits in the corner
  // of the canvas next to the properties panel (320px), clear of most workflows.
  return (
    <div
      role="alertdialog"
      aria-modal="false"
      aria-labelledby="execution-error-title"
      className="fixed right-[336px] top-24 z-50 w-[24rem] max-w-[calc(100vw-2rem)] rounded-lg border border-destructive/40 bg-popover p-5 shadow-2xl shadow-black/60"
    >
      <div className="flex items-center gap-2 text-destructive">
        <AlertCircle className="size-5" />
        <h2 id="execution-error-title" className="text-base font-semibold">Execution Error</h2>
      </div>

      <div className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <div className="eyebrow">Node</div>
            <div className="text-sm text-foreground">{nodeName}</div>
          </div>

          <div className="space-y-1.5">
            <div className="eyebrow">Error</div>
            <div className="max-h-48 overflow-auto rounded-md border border-destructive/30 bg-destructive/10 p-3 font-mono text-xs leading-relaxed text-destructive break-words whitespace-pre-wrap">
              {errorMessage}
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            The run is waiting. You can change the node in the properties panel, then retry it.
          </p>

          <div className="flex gap-2">
            <button
              onClick={onRetry}
              className="flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/25%)] transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Retry
            </button>
            <button
              onClick={onSkip}
              className="flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-input px-3 text-[13px] font-medium text-foreground/90 transition-colors hover:bg-accent disabled:opacity-50"
            >
              Skip
            </button>
            <button
              onClick={onAbort}
              className="flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-input px-3 text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
            >
              Abort
            </button>
          </div>
        </div>
    </div>
  );
}
