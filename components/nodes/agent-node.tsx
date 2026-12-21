'use client';
import React from 'react';
import type { NodeProps } from '@xyflow/react';
import type { AgentData } from '@/types';
import { NodeChrome } from './node-chrome';

export const AgentNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as AgentData;
  const live = (d.mode || 'mock') === 'live';
  return (
    <NodeChrome
      type="agent"
      title={d.name || 'Agent'}
      // The one setting kept on the canvas: a live agent spends money when the workflow runs
      meta={
        <span className="inline-flex items-center gap-1" title={live ? 'Calls the model when run' : 'Returns a canned response'}>
          <span className={`size-1.5 rounded-full ${live ? 'bg-success' : 'bg-muted-foreground/50'}`} />
          {live ? 'live' : 'mock'}
        </span>
      }
      executionState={d.executionState}
      executionError={d.executionError}
    />
  );
};
