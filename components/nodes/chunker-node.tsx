import React from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeChrome } from "./node-chrome";
import type { ChunkerData } from "@/types";

export const ChunkerNode: React.FC<NodeProps> = ({ data }) => {
  const d = data as unknown as ChunkerData;
  const chunkCount = d.chunks?.length || 0;

  return (
    <NodeChrome
      title={d.name || "Chunker"}
      subtitle={d.strategy?.toUpperCase() || "FIXED"}
      color="bg-purple-500"
      executionState={d.executionState}
      executionError={d.executionError}
    >
      <div className="text-[11px] text-gray-700 space-y-1">
        <div className="flex justify-between">
          <span className="text-gray-500">Size:</span>
          <span className="font-medium">{d.chunkSize || 0}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Overlap:</span>
          <span className="font-medium">{d.overlap || 0}</span>
        </div>
        {chunkCount > 0 && (
          <div className="flex justify-between pt-1 border-t">
            <span className="text-gray-500">Chunks:</span>
            <span className="font-medium text-purple-600">{chunkCount}</span>
          </div>
        )}
      </div>
    </NodeChrome>
  );
};
