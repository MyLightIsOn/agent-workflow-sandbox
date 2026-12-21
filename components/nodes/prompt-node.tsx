'use client';
import React from 'react';
import type { NodeProps } from '@xyflow/react';
import type { PromptData } from '@/types';
import { NodeChrome } from './node-chrome';

export const PromptNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as PromptData;
  return (
    <NodeChrome
      type="prompt"
      title={d.name || 'Prompt'}
      executionState={d.executionState}
      executionError={d.executionError}
    />
  );
};
