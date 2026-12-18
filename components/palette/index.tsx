import React from "react";
import PaletteItem from "../palette-item";
import '@/lib/node-types/built-in/index';
import { getPaletteItems } from "@/lib/node-types/registry";
import { NODE_GROUPS, getNodeVisual } from "@/lib/node-types/visuals";

function Pallette() {
  const paletteItems = getPaletteItems();
  return (
    <aside className="flex min-h-0 flex-col border-r border-border bg-card">
      <div className="flex h-9 shrink-0 items-center border-b border-border px-3">
        <span className="eyebrow">Nodes</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2 space-y-2">
        {NODE_GROUPS.map((group) => {
          const items = paletteItems.filter((item) => getNodeVisual(item.type).group === group);
          if (items.length === 0) return null;
          return (
            <div key={group}>
              <div className="px-1.5 pb-1 text-[10.5px] font-medium text-muted-foreground/70">{group}</div>
              {items.map((item) => (
                <PaletteItem
                  key={item.type}
                  type={item.type}
                  label={item.label}
                  meta={item.defaultData}
                />
              ))}
            </div>
          );
        })}
      </div>

      {/* How to connect nodes */}
      <div className="shrink-0 border-t border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        Drag onto the canvas, then connect an{" "}
        <span className="whitespace-nowrap">
          <span className="inline-block size-2 rounded-full align-middle" style={{ background: 'var(--handle-out)' }} /> output
        </span>{" "}
        to an{" "}
        <span className="whitespace-nowrap">
          <span className="inline-block size-2 rounded-full align-middle" style={{ background: 'var(--handle-in)' }} /> input
        </span>
        .
      </div>
    </aside>
  );
}

export default Pallette;
