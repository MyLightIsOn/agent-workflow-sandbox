'use client';
import React from 'react';
import { Position, Handle } from '@xyflow/react';
import type { LucideIcon } from 'lucide-react';
import { getNodeVisual } from '@/lib/node-types/visuals';
import { NodeShapeSvg, SHAPE_ICON_SHIFT, SHAPE_SIZE } from './node-shape';

type ExecutionState = 'idle' | 'executing' | 'completed' | 'error';

const HANDLE_BASE: React.CSSProperties = {
  width: '9px', height: '9px', border: '2px solid var(--background)',
};
/** Input: drag TO it. Neutral; the colour comes from `.react-flow__handle` in globals.css */
export const INPUT_HANDLE_STYLE: React.CSSProperties = HANDLE_BASE;
/** Output: drag FROM it */
export const OUTPUT_HANDLE_STYLE: React.CSSProperties = HANDLE_BASE;
/** A branch that is not (or no longer) the active one */
export const MUTED_HANDLE_STYLE: React.CSSProperties = { ...HANDLE_BASE, background: 'oklch(0.48 0.01 265)' };
/** The branch a router or loop actually took */
export const ACTIVE_HANDLE_STYLE: React.CSSProperties = {
  ...HANDLE_BASE, background: 'var(--success)', boxShadow: '0 0 8px var(--success)',
};

/**
 * Handle ids from before nodes settled on "input left, output right". They are
 * kept, invisible and not connectable, so edges in older saved workflows still
 * attach to something.
 */
const LEGACY_HANDLES: Array<{ id: string; type: 'source' | 'target'; position: Position }> = [
  { id: 'top-source', type: 'source', position: Position.Top },
  { id: 'bottom-source', type: 'source', position: Position.Bottom },
  { id: 'left-source', type: 'source', position: Position.Left },
  { id: 'top-target', type: 'target', position: Position.Top },
  { id: 'bottom-target', type: 'target', position: Position.Bottom },
  { id: 'right-target', type: 'target', position: Position.Right },
];

/**
 * Every node on the canvas: an icon inside its group's shape, with the name
 * (and at most one short line of run-time detail) as a caption. Settings live
 * in the properties panel, not here.
 */
export function NodeChrome({
  type,
  title,
  icon,
  meta,
  captionAbove = false,
  executionState,
  executionError,
  handles,
}: {
  /** Node type: picks the shape and the default icon */
  type: string;
  title: string;
  /** Overrides the type's icon, e.g. per tool kind */
  icon?: LucideIcon;
  /** One short line under the name: what the last run did, or whether a run costs money */
  meta?: React.ReactNode;
  /** Put the caption above the shape, for nodes with a handle at the bottom */
  captionAbove?: boolean;
  executionState?: ExecutionState;
  executionError?: string;
  /** Custom handles (router, loop, …). Omit for the standard input-left / output-right pair. */
  handles?: React.ReactNode;
}) {
  const visual = getNodeVisual(type);
  const Icon = icon ?? visual.icon;
  const { w, h } = SHAPE_SIZE[visual.shape];
  const state = executionState ?? 'idle';
  const failed = state === 'error' && executionError;
  return (
    <div className="node-glyph" data-state={state} style={{ width: w, height: h }}>
      <NodeShapeSvg shape={visual.shape} running={state === 'executing' && (type === 'agent' ? 'agent' : 'other')} />
      <Icon className="node-glyph__icon" aria-label={visual.label} style={{ marginLeft: SHAPE_ICON_SHIFT[visual.shape] }} />

      {handles ?? (
        <>
          {/* Input (left): drag TO it. First target, so edges without a handle id land here.
              An input node starts a flow and reads nothing, so it has none. */}
          {visual.group !== 'Inputs' && (
            <Handle type="target" position={Position.Left} id="left-target" style={INPUT_HANDLE_STYLE} />
          )}
          {/* Output (right): drag FROM it. First source, for the same reason. */}
          <Handle type="source" position={Position.Right} id="right-source" style={OUTPUT_HANDLE_STYLE} />
          {LEGACY_HANDLES.filter(handle => visual.group !== 'Inputs' || handle.type === 'source').map(handle => (
            <Handle
              key={handle.id}
              {...handle}
              isConnectable={false}
              style={{ opacity: 0, pointerEvents: 'none' }}
            />
          ))}
        </>
      )}

      <div className={`node-glyph__caption ${captionAbove ? 'node-glyph__caption--above' : ''}`}>
        <div className="truncate text-[12px] font-medium leading-tight text-foreground/90">{title}</div>
        {meta && !failed && (
          <div className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground line-clamp-2 break-words">{meta}</div>
        )}
        {failed && (
          <div className="mt-0.5 text-[10.5px] leading-snug text-destructive line-clamp-2 break-words" title={executionError}>
            {executionError}
          </div>
        )}
      </div>
    </div>
  );
}
