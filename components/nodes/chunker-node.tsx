import React from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeChrome } from "./node-chrome";
import type { ChunkerData } from "@/types";

export const ChunkerNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as unknown as ChunkerData;
  const chunkCount = d.chunks?.length || 0;
  return (
    <NodeChrome
      type="chunker"
      title={d.name || "Chunker"}
      meta={chunkCount > 0 ? `${chunkCount} ${chunkCount === 1 ? 'chunk' : 'chunks'}` : undefined}
      executionState={d.executionState}
      executionError={d.executionError}
    />
  );
};
