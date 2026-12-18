import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import type { LoopData } from "@/types/loop";
import {
  ACTIVE_HANDLE_STYLE, INPUT_HANDLE_STYLE, MUTED_HANDLE_STYLE, NodeBadge, NodeChrome, NodeRow,
} from "./node-chrome";

const CONTINUE_HANDLE_STYLE: React.CSSProperties = { ...MUTED_HANDLE_STYLE, background: 'var(--node-loop)' };

export const LoopNode: React.FC<NodeProps> = ({ data }) => {
  const loopData = data as unknown as LoopData;
  const executionState = loopData?.executionState || 'idle';

  const currentIter = loopData.currentIteration || 0;
  const maxIter = loopData.maxIterations || 10;

  // Format break condition for display
  let breakConditionText = '';
  if (loopData.breakCondition) {
    if (loopData.breakCondition.type === 'always') {
      breakConditionText = `Max ${maxIter} iterations`;
    } else if (loopData.breakCondition.type === 'keyword') {
      const keywords = loopData.breakCondition.keywords.slice(0, 2).join(', ');
      const suffix = loopData.breakCondition.keywords.length > 2 ? '…' : '';
      breakConditionText = `Until: ${keywords}${suffix}`;
    } else if (loopData.breakCondition.type === 'llm-judge') {
      breakConditionText = `LLM Judge: ${loopData.breakCondition.model.split('/')[1] || loopData.breakCondition.model}`;
    }
  }

  const isExecuting = executionState === 'executing';
  const hasExited = loopData.executedExit;

  return (
    <NodeChrome
      type="loop"
      title={loopData.name || 'Loop'}
      badge={hasExited ? <NodeBadge tone="primary">Exited</NodeBadge> : undefined}
      executionState={loopData.executionState}
      executionError={loopData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={{ ...INPUT_HANDLE_STYLE, top: '50%' }} />
          {/* Continue: into the loop body (right side) */}
          <Handle
            type="source"
            position={Position.Right}
            id="continue"
            style={{
              ...(hasExited ? MUTED_HANDLE_STYLE : isExecuting ? ACTIVE_HANDLE_STYLE : CONTINUE_HANDLE_STYLE),
              top: '50%',
            }}
          />
          {/* Exit: carries on after the loop (bottom) */}
          <Handle
            type="source"
            position={Position.Bottom}
            id="exit"
            style={{ ...(hasExited ? ACTIVE_HANDLE_STYLE : MUTED_HANDLE_STYLE), left: '50%' }}
          />
        </>
      }
    >
      <NodeRow label="Iterations">
        <span className={isExecuting ? 'text-primary' : undefined}>{currentIter}/{maxIter}</span>
      </NodeRow>

      {breakConditionText && (
        <div className="rounded bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground truncate">
          {breakConditionText}
        </div>
      )}

      {/* Which handle is which */}
      <div className="flex items-center justify-between text-[10px] text-muted-foreground/80 pt-0.5">
        <span>exit ↓</span>
        <span>continue →</span>
      </div>
    </NodeChrome>
  );
};
