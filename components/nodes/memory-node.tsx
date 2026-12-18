import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import type { MemoryData } from "@/types/memory";
import { INPUT_HANDLE_STYLE, NodeChrome, NodeRow, OUTPUT_HANDLE_STYLE } from "./node-chrome";

export const MemoryNode: React.FC<NodeProps> = ({ data }) => {
  const memoryData = data as unknown as MemoryData;
  const keyCount = memoryData.keys?.length || 0;

  return (
    <NodeChrome
      type="memory"
      title={memoryData.name || 'Memory'}
      subtitle={memoryData.mode === 'read' ? 'Read' : 'Write'}
      executionState={memoryData.executionState}
      executionError={memoryData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={{ ...INPUT_HANDLE_STYLE, top: '50%' }} />
          <Handle type="source" position={Position.Right} id="output" style={{ ...OUTPUT_HANDLE_STYLE, top: '50%' }} />
        </>
      }
    >
      <NodeRow label="Scope">{memoryData.scope === 'global' ? 'Global' : 'Workflow'}</NodeRow>
      {keyCount > 0 && <NodeRow label="Keys">{keyCount}</NodeRow>}
    </NodeChrome>
  );
};
