'use client';
import React from 'react';
import { getNodeVisual } from '@/lib/node-types/visuals';

interface TemplateCardProps {
  name: string;
  description: string | null;
  nodeCount: number;
  nodeTypes: string[];   // all types including duplicates, e.g. ['agent','agent','result']
  createdAt?: number;    // shown for user templates only
  showDelete?: boolean;
  onLoad: () => void;
  onDelete?: () => void;
}

function NodeTypeBadge({ type, count }: { type: string; count: number }) {
  const visual = getNodeVisual(type);
  const Icon = visual.icon;
  return (
    <span
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
      style={{ color: visual.color, background: `color-mix(in oklch, ${visual.color} 14%, transparent)` }}
    >
      <Icon className="size-3" />
      {visual.label}
      {count > 1 && <span className="opacity-70">×{count}</span>}
    </span>
  );
}

export function TemplateCard({
  name,
  description,
  nodeCount,
  nodeTypes,
  createdAt,
  showDelete = false,
  onLoad,
  onDelete,
}: TemplateCardProps) {
  const typeCounts = nodeTypes.reduce<Record<string, number>>((acc, t) => {
    acc[t] = (acc[t] ?? 0) + 1;
    return acc;
  }, {});
  const uniqueTypes = [...new Set(nodeTypes)];

  const formattedDate = createdAt
    ? new Date(createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  return (
    <div className="group border border-border rounded-lg p-4 bg-card flex flex-col gap-3 transition-colors hover:border-primary/40 hover:bg-popover">
      <div>
        <div className="text-sm font-semibold text-foreground leading-snug">{name}</div>
        {description && (
          <div className="text-xs text-muted-foreground mt-1 leading-relaxed line-clamp-2">{description}</div>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {uniqueTypes.map((type) => (
          <NodeTypeBadge key={type} type={type} count={typeCounts[type]} />
        ))}
      </div>
      <div className="flex items-center justify-between mt-auto pt-1">
        <span className="font-mono text-[11px] text-muted-foreground/80">
          {nodeCount} node{nodeCount !== 1 ? 's' : ''}
          {formattedDate ? ` · ${formattedDate}` : ''}
        </span>
        <div className="flex items-center gap-2">
          {showDelete && onDelete && (
            <button
              onClick={onDelete}
              className="inline-flex h-7 items-center rounded-md border border-input px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
            >
              Delete
            </button>
          )}
          <button
            onClick={onLoad}
            className="inline-flex h-7 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/25%)] transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Load
          </button>
        </div>
      </div>
    </div>
  );
}
