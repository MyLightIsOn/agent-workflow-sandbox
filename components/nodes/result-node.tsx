'use client';
import React from 'react';
import type { NodeProps } from '@xyflow/react';
import type { OutputData } from '@/types';
import { NodeChrome } from './node-chrome';

export const ResultNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as OutputData;
  return (
    <NodeChrome
      type="result"
      title={d.name || 'Result'}
      executionState={d.executionState}
      executionError={d.executionError}
    >
      <div className={`whitespace-pre-wrap break-words line-clamp-5 ${d.preview ? 'text-foreground/80' : 'text-muted-foreground/70 italic'}`}>
        {d.preview || 'Will show the final result.'}
      </div>
    </NodeChrome>
  );
};
