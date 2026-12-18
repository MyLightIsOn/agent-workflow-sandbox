import type { Edge } from "@xyflow/react";
import type { TypedNode } from "@/types";
import { stripRunState, workflowFileName } from "./parseWorkflow";

/** The JSON written to disk: the workflow itself, without last-run state. */
export function serializeWorkflow({ nodes, edges, name }: { nodes: TypedNode[]; edges: Edge[]; name?: string }): string {
  return JSON.stringify({ name: name?.trim() || undefined, ...stripRunState({ nodes, edges }) }, null, 2);
}

export function exportJSON({ nodes, edges, name }: { nodes: TypedNode[]; edges: Edge[]; name?: string }) {
  const payload = serializeWorkflow({ nodes, edges, name });
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = workflowFileName(name);
  a.click();
  URL.revokeObjectURL(url);
}
