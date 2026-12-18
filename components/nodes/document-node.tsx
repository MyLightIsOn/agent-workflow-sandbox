import React from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeChrome } from "./node-chrome";
import type { DocumentData } from "@/types";

export const DocumentNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as DocumentData;
  const sizeKB = d.size ? (d.size / 1024).toFixed(1) : '0.0';

  return (
    <NodeChrome
      title={d.name || "Document"}
      subtitle={d.fileType?.toUpperCase() || "File"}
      color="bg-emerald-500"
      executionState={d.executionState}
      executionError={d.executionError}
    >
      <div className="text-[11px] text-gray-700">
        {d.fileName ? (
          <>
            <div className="font-medium truncate max-w-[180px]">{d.fileName}</div>
            <div className="text-gray-500 mt-1">{sizeKB} KB</div>
            {d.content && (
              <div className="text-gray-500">{d.content.length} characters</div>
            )}
          </>
        ) : (
          <div className="text-gray-500">No file uploaded</div>
        )}
      </div>
    </NodeChrome>
  );
};
