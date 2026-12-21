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
      meta={d.preview ? <span title={d.preview}>{d.preview}</span> : undefined}
      executionState={d.executionState}
      executionError={d.executionError}
    />
  );
};
