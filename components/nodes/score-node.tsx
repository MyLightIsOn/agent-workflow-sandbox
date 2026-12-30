import React from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeChrome } from "./node-chrome";
import { scoreCaption } from "@/lib/score/defaults";
import type { ScoreData } from "@/types";

export const ScoreNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as unknown as ScoreData;
  return (
    <NodeChrome
      type="score"
      title={d.name || "Score"}
      // Pass and fail are words here, not colours: colour on the canvas reports run state only
      meta={scoreCaption(d)}
      executionState={d.executionState}
      executionError={d.executionError}
    />
  );
};
