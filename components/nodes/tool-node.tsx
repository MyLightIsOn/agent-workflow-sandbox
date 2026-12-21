'use client';
import React from 'react';
import type { NodeProps } from '@xyflow/react';
import { Globe, Search, Table2, Terminal, type LucideIcon } from 'lucide-react';
import type { ToolData } from '@/types';
import { NodeChrome } from './node-chrome';

/** Each tool kind gets its own icon, so the canvas shows what the tool does */
const TOOL_ICONS: Record<string, LucideIcon> = {
  'web-search': Search,
  'code-exec': Terminal,
  'http': Globe,
  'database': Table2,
};

export const ToolNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as ToolData;
  return (
    <NodeChrome
      type="tool"
      title={d.name || 'Tool'}
      icon={TOOL_ICONS[d.kind ?? 'web-search']}
      executionState={d.executionState}
      executionError={d.executionError}
    />
  );
};
