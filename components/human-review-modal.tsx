'use client';

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface HumanReviewModalProps {
  open: boolean;
  reviewerLabel: string;
  nodeName: string;
  instructions?: string;
  content: string;
  mode: 'approve-reject' | 'edit-and-approve';
  onDecision: (decision: 'approved' | 'rejected', editedContent?: string) => void;
}

export function HumanReviewModal({
  open,
  reviewerLabel,
  nodeName,
  instructions,
  content,
  mode,
  onDecision,
}: HumanReviewModalProps) {
  const [editedContent, setEditedContent] = useState(content);

  // Keep editedContent in sync when content prop changes (new review sessions)
  React.useEffect(() => {
    setEditedContent(content);
  }, [content]);

  const handleApprove = () => {
    if (mode === 'edit-and-approve') {
      onDecision('approved', editedContent);
    } else {
      onDecision('approved');
    }
  };

  const handleReject = () => {
    onDecision('rejected');
  };

  return (
    <Dialog open={open} onOpenChange={() => { /* modal requires explicit decision */ }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {reviewerLabel} — {nodeName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Instructions */}
          {instructions && instructions.trim().length > 0 && (
            <div className="bg-info/10 border border-info/25 rounded-md p-3 text-[13px] leading-relaxed text-foreground/90">
              <span className="font-medium">Instructions: </span>
              {instructions}
            </div>
          )}

          {/* Content area */}
          <div className="grid gap-2">
            <label className="text-xs text-muted-foreground font-medium">
              Content to Review
            </label>
            {mode === 'edit-and-approve' ? (
              <textarea
                className="field h-auto min-h-[200px] max-h-[400px] p-3 font-mono text-xs leading-relaxed resize-y"
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                placeholder="Content will appear here..."
              />
            ) : (
              <div className="w-full min-h-[200px] max-h-[400px] overflow-y-auto rounded-md border border-input bg-background/60 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                {content || <span className="text-muted-foreground/70">(No content)</span>}
              </div>
            )}
            {mode === 'edit-and-approve' && (
              <div className="text-[11px] text-muted-foreground">
                You may edit the content above before approving.
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex gap-3 pt-2">
            <button
              onClick={handleReject}
              className="flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-input px-3 text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
            >
              Reject
            </button>
            <button
              onClick={handleApprove}
              className="flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/25%)] transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Approve
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
