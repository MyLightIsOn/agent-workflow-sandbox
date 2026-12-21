"use client";

import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import type { HumanReviewData } from "@/types/human-review";
import { INPUT_HANDLE_STYLE, NodeChrome, OUTPUT_HANDLE_STYLE } from "./node-chrome";

export const HumanReviewNode: React.FC<NodeProps> = ({ data }) => {
  const reviewData = data as unknown as HumanReviewData;

  const multi = reviewData.multiReview;
  const hasMultiReview = multi?.enabled && (multi.reviewerCount ?? 0) > 0;

  // What the review came to, or how far it has got
  let meta: React.ReactNode;
  if (reviewData.lastDecision) {
    meta = (
      <span className={reviewData.lastDecision === 'approved' ? 'text-success' : 'text-destructive'}>
        {reviewData.lastDecision}
      </span>
    );
  } else if (hasMultiReview && multi) {
    const decided = multi.decisions?.length ?? 0;
    meta = `${decided} / ${multi.reviewerCount} reviewed`;
  } else if (reviewData.executionState === 'executing') {
    meta = 'awaiting review';
  }

  return (
    <NodeChrome
      type="human-review"
      title={reviewData.name || 'Human Review'}
      meta={meta}
      executionState={reviewData.executionState}
      executionError={reviewData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={INPUT_HANDLE_STYLE} />
          <Handle type="source" position={Position.Right} id="output" style={OUTPUT_HANDLE_STYLE} />
        </>
      }
    />
  );
};
