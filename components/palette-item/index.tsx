import React from "react";
import { GripVertical } from "lucide-react";
import type { NodeData } from "@/types";
import { getNodeVisual } from "@/lib/node-types/visuals";

function PaletteItem({
  type,
  label,
  meta,
}: {
  type: string;
  label: string;
  meta?: NodeData;
}) {
  const visual = getNodeVisual(type);
  const Icon = visual.icon;
  const onDragStart = (event: React.DragEvent<HTMLDivElement>) => {
    event.dataTransfer.setData(
      "application/reactflow",
      JSON.stringify({ type, meta }),
    );
    event.dataTransfer.effectAllowed = "move";
  };
  return (
    <div
      draggable
      onDragStart={onDragStart}
      title={visual.description}
      className="group flex w-full items-center gap-2.5 rounded-md border border-transparent px-1.5 py-1 cursor-grab transition-colors hover:border-border hover:bg-accent/60 active:cursor-grabbing"
    >
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded"
        style={{ color: visual.color, background: `color-mix(in oklch, ${visual.color} 16%, transparent)` }}
      >
        <Icon className="size-3.5" />
      </span>
      <span className="flex-1 truncate text-[13px] text-foreground/90">{label}</span>
      <GripVertical className="size-3.5 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/60" />
    </div>
  );
}

export default PaletteItem;
