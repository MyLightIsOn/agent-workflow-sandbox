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
      meta={d.empty
        ? <span className="text-warning">No input received</span>
        : d.preview ? <span title={d.preview}>{d.preview}</span> : undefined}
      // A result that received nothing ran, but it is not a success: no green outline
      executionState={d.empty && d.executionState === 'completed' ? 'idle' : d.executionState}
      executionError={d.executionError}
    />
  );
};
