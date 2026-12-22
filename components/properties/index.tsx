'use client';
import React from "react";
import { MousePointerClick } from "lucide-react";
import { Input } from "../ui/input";
import type { NodeData } from "@/types";
import { useSelectedNode } from "@/lib/store/selectors";
import { useWorkflowStore } from "@/lib/store/workflow-store";
import '@/lib/node-types/built-in/index';
import { getNodeType } from "@/lib/node-types/registry";
import { getNodeVisual } from "@/lib/node-types/visuals";
import { ModelCalls } from "./model-calls";

function PropertiesPanel() {
  const selected = useSelectedNode();
  const updateNodeData = useWorkflowStore(s => s.updateNodeData);

  const onChange = (patch: Partial<NodeData>) => {
    if (!selected) return;
    updateNodeData(selected.id, patch);
  };

  if (!selected)
    return (
      <>
        <div className="flex h-9 shrink-0 items-center border-b border-border px-3">
          <span className="eyebrow">Properties</span>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
          <MousePointerClick className="size-5 text-muted-foreground/50" />
          <div className="text-[13px] text-muted-foreground">
            Select a node to edit its properties.
          </div>
        </div>
      </>
    );
  const { id, type, data } = selected;

  const nodeTypeDef = getNodeType(type ?? '');
  const PropertiesComponent = nodeTypeDef?.propertiesComponent ?? null;
  const visual = getNodeVisual(type);
  const Icon = visual.icon;

  return (
    <>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="eyebrow text-foreground/90!">{visual.label}</span>
        <span className="ml-auto truncate font-mono text-[10px] text-muted-foreground/60" title={`Node id: ${id}`}>
          {id.slice(0, 8)}
        </span>
      </div>
      <div className="properties-form min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Name</label>
          <Input
            value={data.name || ""}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </div>
        {PropertiesComponent ? (
          <PropertiesComponent
            data={data as Record<string, unknown>}
            onChange={onChange as (patch: Record<string, unknown>) => void}
          />
        ) : (
          <div className="text-sm text-muted-foreground">No properties available for this node type.</div>
        )}
        <ModelCalls nodeId={id} />
      </div>
    </>
  );
}

export default PropertiesPanel;
