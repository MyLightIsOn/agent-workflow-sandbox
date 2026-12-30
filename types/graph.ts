import type { XYPosition } from "@xyflow/react";
import type { AgentData } from "./agent";
import type { ToolData } from "./tool";
import type { OutputData } from "./output";
import { PromptData } from "@/types/prompt";
import { DocumentData } from "@/types/document";
import { ChunkerData } from "@/types/chunker";
import { RouterData } from "@/types/router";
import { LoopData } from "@/types/loop";
import { MemoryData } from "@/types/memory";
import { HumanReviewData } from "@/types/human-review";
import { ScoreData } from "@/types/score";

export type NodeData = AgentData | ToolData | OutputData | PromptData | DocumentData | ChunkerData | RouterData | LoopData | MemoryData | HumanReviewData | ScoreData;

export type TypedNode = {
  id: string;
  type?: string;
  position: XYPosition;
  data: NodeData;
  selected?: boolean;
  dragging?: boolean;
  width?: number;
  height?: number;
};

export type Id = string;
