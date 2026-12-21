import React from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeChrome } from "./node-chrome";
import type { DocumentData } from "@/types";

export const DocumentNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as DocumentData;
  return (
    <NodeChrome
      type="document"
      title={d.name || "Document"}
      meta={d.fileName ? <span title={d.fileName}>{d.fileName}</span> : 'No file'}
      executionState={d.executionState}
      executionError={d.executionError}
    />
  );
};
