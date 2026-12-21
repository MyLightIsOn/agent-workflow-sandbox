import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import type { MemoryData } from "@/types/memory";
import { INPUT_HANDLE_STYLE, NodeChrome, OUTPUT_HANDLE_STYLE } from "./node-chrome";

export const MemoryNode: React.FC<NodeProps> = ({ data }) => {
  const memoryData = data as unknown as MemoryData;
  return (
    <NodeChrome
      type="memory"
      title={memoryData.name || 'Memory'}
      meta={memoryData.mode === 'read' ? 'read' : 'write'}
      executionState={memoryData.executionState}
      executionError={memoryData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={INPUT_HANDLE_STYLE} />
          <Handle type="source" position={Position.Right} id="output" style={OUTPUT_HANDLE_STYLE} />
        </>
      }
    />
  );
};
