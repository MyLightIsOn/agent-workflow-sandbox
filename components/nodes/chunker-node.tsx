import React from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeChrome, NodeRow } from "./node-chrome";
import type { ChunkerData } from "@/types";

export const ChunkerNode: React.FC<NodeProps> = ({ data }) => {
  const d = data as unknown as ChunkerData;
  const chunkCount = d.chunks?.length || 0;

  return (
    <NodeChrome
      type="chunker"
      title={d.name || "Chunker"}
      subtitle={d.strategy === 'semantic' ? 'Semantic' : 'Fixed'}
      executionState={d.executionState}
      executionError={d.executionError}
    >
      <NodeRow label="Size">{d.chunkSize || 0}</NodeRow>
      <NodeRow label="Overlap">{d.overlap || 0}</NodeRow>
      {chunkCount > 0 && (
        <NodeRow label="Chunks"><span className="text-primary">{chunkCount}</span></NodeRow>
      )}
    </NodeChrome>
  );
};
