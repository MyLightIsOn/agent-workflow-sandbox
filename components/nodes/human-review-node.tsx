"use client";

import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import { Check, Clock, X } from "lucide-react";
import type { HumanReviewData, ApprovalRule, ReviewDecision } from "@/types/human-review";
import { INPUT_HANDLE_STYLE, NodeBadge, NodeChrome, OUTPUT_HANDLE_STYLE } from "./node-chrome";

function formatApprovalRule(rule: ApprovalRule, reviewerCount: number): string {
  if (rule.type === '1-of-n') return 'Any';
  if (rule.type === 'all-required') return 'All';
  if (rule.type === 'm-of-n') return `${rule.m}-of-${reviewerCount}`;
  return '';
}

function ReviewerSlot({ index, decision }: { index: number; decision?: ReviewDecision }) {
  const base = 'flex size-5 items-center justify-center rounded-full';
  if (!decision) {
    return (
      <span className={`${base} bg-muted text-muted-foreground`} title={`Reviewer ${index + 1}: Pending`}>
        <Clock className="size-3" />
      </span>
    );
  }
  if (decision.decision === 'approved') {
    return (
      <span className={`${base} bg-success/15 text-success`} title={`${decision.reviewer}: Approved`}>
        <Check className="size-3" strokeWidth={3} />
      </span>
    );
  }
  return (
    <span className={`${base} bg-destructive/15 text-destructive`} title={`${decision.reviewer}: Rejected`}>
      <X className="size-3" strokeWidth={3} />
    </span>
  );
}

export const HumanReviewNode: React.FC<NodeProps> = ({ data }) => {
  const reviewData = data as unknown as HumanReviewData;

  const multi = reviewData.multiReview;
  const hasMultiReview = multi?.enabled && (multi.reviewerCount ?? 0) > 0;

  // Build reviewer slots
  const reviewerSlots: React.ReactNode[] = [];
  if (hasMultiReview && multi) {
    const count = multi.reviewerCount;
    const decisions = multi.decisions ?? [];
    for (let i = 0; i < count; i++) {
      reviewerSlots.push(
        <ReviewerSlot key={i} index={i} decision={decisions[i]} />
      );
    }
  }

  const approvalRuleLabel =
    hasMultiReview && multi
      ? formatApprovalRule(multi.approvalRule, multi.reviewerCount)
      : null;

  return (
    <NodeChrome
      type="human-review"
      title={reviewData.name || 'Human Review'}
      subtitle={reviewData.reviewMode === 'edit-and-approve' ? 'Edit & approve' : 'Approve / reject'}
      badge={
        reviewData.lastDecision ? (
          <NodeBadge tone={reviewData.lastDecision === 'approved' ? 'success' : 'destructive'}>
            {reviewData.lastDecision}
          </NodeBadge>
        ) : undefined
      }
      executionState={reviewData.executionState}
      executionError={reviewData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={{ ...INPUT_HANDLE_STYLE, top: '50%' }} />
          <Handle type="source" position={Position.Right} id="output" style={{ ...OUTPUT_HANDLE_STYLE, top: '50%' }} />
        </>
      }
    >
      {hasMultiReview && multi && (
        <div className="text-muted-foreground">
          <span className="text-foreground/90">{multi.reviewerCount} reviewers</span>
          {approvalRuleLabel && <span> · {approvalRuleLabel}</span>}
        </div>
      )}

      {reviewerSlots.length > 0 && (
        <div className="flex items-center gap-1 flex-wrap">{reviewerSlots}</div>
      )}

      {!hasMultiReview && !reviewData.lastDecision && (
        <div className="flex items-center gap-1.5 text-muted-foreground/80">
          <Clock className="size-3" />
          <span>Awaiting review</span>
        </div>
      )}
    </NodeChrome>
  );
};
