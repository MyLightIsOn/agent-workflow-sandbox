import React from "react";
import { GripVertical } from "lucide-react";
import type { NodeData } from "@/types";
import { getNodeVisual } from "@/lib/node-types/visuals";
import { NodeShapeSvg, SHAPE_ICON_SHIFT } from "@/components/nodes/node-shape";

const PALETTE_SCALE = 0.4;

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
      {/* The same outline the node has on the canvas, in miniature */}
      <span className="palette-shape relative flex h-7 w-9 shrink-0 items-center justify-center text-foreground/80">
        <NodeShapeSvg shape={visual.shape} scale={PALETTE_SCALE} />
        <Icon
          className="absolute size-3.5"
          style={{ marginLeft: SHAPE_ICON_SHIFT[visual.shape] * PALETTE_SCALE * 2 }}
        />
      </span>
      <span className="flex-1 truncate text-[13px] text-foreground/90">{label}</span>
      <GripVertical className="size-3.5 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/60" />
    </div>
  );
}

export default PaletteItem;
