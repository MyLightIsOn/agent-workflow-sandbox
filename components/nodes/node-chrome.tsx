'use client';
import React from 'react';
import { Position, Handle } from '@xyflow/react';

/** Shared look for every node card: fixed width so layouts stay predictable */
export const NODE_CARD_CLASS = 'bg-white/90 backdrop-blur rounded-2xl shadow-sm w-[240px]';

export const INPUT_HANDLE_STYLE: React.CSSProperties = {
  background: '#10b981', width: '10px', height: '10px', border: '2px solid white',
};
export const OUTPUT_HANDLE_STYLE: React.CSSProperties = {
  background: '#3b82f6', width: '10px', height: '10px', border: '2px solid white',
};

export function executionBorder(executionState?: 'idle' | 'executing' | 'completed' | 'error'): string {
  return executionState === 'executing' ? 'border-blue-500 border-2 animate-pulse' :
    executionState === 'completed' ? 'border-green-500 border-2' :
    executionState === 'error' ? 'border-red-500 border-2' :
    'border';
}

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

export function NodeChrome({
  title,
  subtitle,
  color = '',
  children,
  executionState,
  executionError,
}: {
  title: string | React.ReactNode;
  subtitle?: string;
  color?: string;
  children?: React.ReactNode;
  executionState?: 'idle' | 'executing' | 'completed' | 'error';
  executionError?: string;
}) {
  return (
    <div className={`${NODE_CARD_CLASS} ${executionBorder(executionState)}`}>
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

      <div
        className={`px-3 py-2 rounded-t-2xl text-xs font-medium ${color} text-white truncate`}
      >
        {title}
      </div>
      <div className="p-3 space-y-2 min-w-0">
        {subtitle && (
          <div className="text-[11px] text-gray-500">{subtitle}</div>
        )}
        <div className="text-sm min-w-0 break-words">{children}</div>
        {executionState === 'error' && executionError && (
          <div className="text-[11px] text-red-600 line-clamp-3" title={executionError}>
            {executionError}
          </div>
        )}
      </div>
    </div>
  );
}
