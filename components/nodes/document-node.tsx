import React from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeChrome, NodeRow } from "./node-chrome";
import type { DocumentData } from "@/types";

export const DocumentNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as DocumentData;
  const sizeKB = d.size ? (d.size / 1024).toFixed(1) : '0.0';

  return (
    <NodeChrome
      type="document"
      title={d.name || "Document"}
      subtitle={d.fileType?.toUpperCase()}
      executionState={d.executionState}
      executionError={d.executionError}
    >
      {d.fileName ? (
        <>
          <div className="font-medium text-foreground/90 truncate">{d.fileName}</div>
          <NodeRow label="Size">{sizeKB} KB</NodeRow>
          {d.content && <NodeRow label="Characters">{d.content.length.toLocaleString()}</NodeRow>}
        </>
      ) : (
        <div className="text-muted-foreground/70 italic">No file uploaded</div>
      )}
    </NodeChrome>
  );
};
