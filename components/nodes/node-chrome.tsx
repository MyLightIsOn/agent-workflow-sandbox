'use client';
import React from 'react';
import { Position, Handle } from '@xyflow/react';
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { getNodeVisual } from '@/lib/node-types/visuals';

type ExecutionState = 'idle' | 'executing' | 'completed' | 'error';

/** Shared look for every node card: fixed 240px width so layouts stay predictable */
export const NODE_CARD_CLASS = 'node-card';

const HANDLE_BASE: React.CSSProperties = {
  width: '11px', height: '11px', border: '2px solid var(--card)',
};
/** Input (green): drag TO it */
export const INPUT_HANDLE_STYLE: React.CSSProperties = { ...HANDLE_BASE, background: 'var(--handle-in)' };
/** Output (blue): drag FROM it */
export const OUTPUT_HANDLE_STYLE: React.CSSProperties = { ...HANDLE_BASE, background: 'var(--handle-out)' };
/** A branch that is not (or no longer) the active one */
export const MUTED_HANDLE_STYLE: React.CSSProperties = { ...HANDLE_BASE, background: 'oklch(0.6 0.02 265)' };
/** The branch a router or loop actually took */
export const ACTIVE_HANDLE_STYLE: React.CSSProperties = {
  ...HANDLE_BASE, background: 'var(--primary)', boxShadow: '0 0 10px oklch(0.8 0.15 68 / 70%)',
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

function StateIcon({ state }: { state?: ExecutionState }) {
  if (state === 'executing') return <Loader2 className="size-3.5 animate-spin text-primary" aria-label="Running" />;
  if (state === 'completed') return <Check className="size-3.5 text-success" strokeWidth={3} aria-label="Completed" />;
  if (state === 'error') return <AlertCircle className="size-3.5 text-destructive" aria-label="Failed" />;
  return null;
}

/** A small label/value row for node bodies */
export function NodeRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono text-foreground/90 truncate">{children}</span>
    </div>
  );
}

/** A small pill for node headers and bodies */
export function NodeBadge({ children, tone = 'neutral', title }: {
  children: React.ReactNode;
  tone?: 'neutral' | 'success' | 'destructive' | 'primary';
  title?: string;
}) {
  const tones = {
    neutral: 'bg-muted text-muted-foreground',
    success: 'bg-success/15 text-success',
    destructive: 'bg-destructive/15 text-destructive',
    primary: 'bg-primary/15 text-primary',
  };
  return (
    <span title={title} className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function NodeChrome({
  type,
  title,
  subtitle,
  badge,
  children,
  executionState,
  executionError,
  handles,
}: {
  /** Node type: picks the icon, hue and type label */
  type: string;
  title: string;
  /** Extra detail after the type label, e.g. the provider */
  subtitle?: string;
  /** Shown at the right of the header */
  badge?: React.ReactNode;
  children?: React.ReactNode;
  executionState?: ExecutionState;
  executionError?: string;
  /** Custom handles (router, loop, …). Omit for the standard input-left / output-right pair. */
  handles?: React.ReactNode;
}) {
  const visual = getNodeVisual(type);
  const Icon = visual.icon;
  // Type label, then any detail. A node still carrying its default name does not repeat it.
  const secondLine = [title === visual.label ? null : visual.label, subtitle].filter(Boolean).join(' · ');
  return (
    <div className={NODE_CARD_CLASS} data-state={executionState ?? 'idle'}>
      {handles ?? (
        <>
          {/* Input (green, left): drag TO it. First target, so edges without a handle id land here. */}
          <Handle type="target" position={Position.Left} id="left-target" style={INPUT_HANDLE_STYLE} />
          {/* Output (blue, right): drag FROM it. First source, for the same reason. */}
          <Handle type="source" position={Position.Right} id="right-source" style={OUTPUT_HANDLE_STYLE} />
          {LEGACY_HANDLES.map(handle => (
            <Handle
              key={handle.id}
              {...handle}
              isConnectable={false}
              style={{ opacity: 0, pointerEvents: 'none' }}
            />
          ))}
        </>
      )}

      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <div
          className="flex size-7 shrink-0 items-center justify-center rounded-md"
          style={{ color: visual.color, background: `color-mix(in oklch, ${visual.color} 16%, transparent)` }}
        >
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium leading-tight text-foreground">{title}</div>
          {secondLine && (
            <div className="truncate text-[10.5px] leading-tight text-muted-foreground mt-0.5">{secondLine}</div>
          )}
        </div>
        {badge}
        <StateIcon state={executionState} />
      </div>

      {(children || (executionState === 'error' && executionError)) && (
        <div className="border-t border-border px-3 py-2.5 space-y-2 min-w-0 text-[11.5px] leading-relaxed">
          {children && <div className="min-w-0 break-words space-y-1.5">{children}</div>}
          {executionState === 'error' && executionError && (
            <div className="text-[11px] text-destructive line-clamp-3" title={executionError}>
              {executionError}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
