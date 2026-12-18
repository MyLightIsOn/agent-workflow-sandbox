'use client';

import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertCircle } from 'lucide-react';

interface ErrorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeName: string;
  errorMessage: string;
  onRetry: () => void;
  onSkip: () => void;
  onAbort: () => void;
}

export function ErrorDialog({
  open,
  onOpenChange,
  nodeName,
  errorMessage,
  onRetry,
  onSkip,
  onAbort,
}: ErrorDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 text-destructive">
            <AlertCircle className="size-5" />
            <DialogTitle>Execution Error</DialogTitle>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="eyebrow">Node</div>
            <div className="text-sm text-foreground">{nodeName}</div>
          </div>

          <div className="space-y-1.5">
            <div className="eyebrow">Error</div>
            <div className="max-h-48 overflow-auto rounded-md border border-destructive/30 bg-destructive/10 p-3 font-mono text-xs leading-relaxed text-destructive break-words">
              {errorMessage}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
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
      </DialogContent>
    </Dialog>
  );
}
