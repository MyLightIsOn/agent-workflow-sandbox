import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import type { LoopData } from "@/types/loop";
import {
  ACTIVE_HANDLE_STYLE, INPUT_HANDLE_STYLE, MUTED_HANDLE_STYLE, NodeChrome, OUTPUT_HANDLE_STYLE,
} from "./node-chrome";

export const LoopNode: React.FC<NodeProps> = ({ data }) => {
  const loopData = data as unknown as LoopData;
  const currentIter = loopData.currentIteration || 0;
  const maxIter = loopData.maxIterations || 10;
  const isExecuting = loopData.executionState === 'executing';
  const hasExited = loopData.executedExit;

  return (
    <NodeChrome
      type="loop"
      title={loopData.name || 'Loop'}
      meta={currentIter > 0 || isExecuting ? `${currentIter} / ${maxIter}` : undefined}
      // The exit handle sits at the bottom, so the caption goes on top
      captionAbove
      executionState={loopData.executionState}
      executionError={loopData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={INPUT_HANDLE_STYLE} />
          {/* Continue: into the loop body (right) */}
          <Handle
            type="source"
            position={Position.Right}
            id="continue"
            title="continue"
            // Green once the body has been entered, and it stays green after the exit
            style={currentIter > 0 || isExecuting ? ACTIVE_HANDLE_STYLE : hasExited ? MUTED_HANDLE_STYLE : OUTPUT_HANDLE_STYLE}
          />
          {/* Exit: carries on after the loop (bottom) */}
          <Handle
            type="source"
            position={Position.Bottom}
            id="exit"
            title="exit"
            style={hasExited ? ACTIVE_HANDLE_STYLE : OUTPUT_HANDLE_STYLE}
          />
        </>
      }
    />
  );
};
