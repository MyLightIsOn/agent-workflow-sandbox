'use client';
import React from 'react';
import type { NodeProps } from '@xyflow/react';
import { BookOpen, Save } from 'lucide-react';
import type { AgentData } from '@/types';
import { NodeBadge, NodeChrome } from './node-chrome';

const PROVIDER_NAMES: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  ollama: 'Ollama',
};

export const AgentNode: React.FC<NodeProps> = ({ data }) => {
  const d = (data || {}) as AgentData;

  // Parse provider from model string (format: provider/model-id)
  const modelString = d.model || 'openai/gpt-4o-mini';
  const [provider, modelId] = modelString.split('/');
  const mode = d.mode || 'mock';

  const details = [
    d.temperature !== undefined ? `temp ${d.temperature.toFixed(1)}` : null,
    d.streaming ? 'stream' : null,
  ].filter(Boolean);

  return (
    <NodeChrome
      type="agent"
      title={d.name || 'Agent'}
      subtitle={PROVIDER_NAMES[provider] ?? provider}
      badge={<NodeBadge tone={mode === 'live' ? 'success' : 'neutral'}>{mode}</NodeBadge>}
      executionState={d.executionState}
      executionError={d.executionError}
    >
      <div className="font-mono text-[11.5px] text-foreground/90 truncate">
        {modelId || 'gpt-4o-mini'}
      </div>
      {details.length > 0 && (
        <div className="text-[10.5px] text-muted-foreground">{details.join(' · ')}</div>
      )}
      {((d.memoryRead && d.memoryRead.length > 0) || d.memoryWrite) && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {d.memoryRead?.map((key) => (
            <span key={key} title={`Reads "${key}" from memory`} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              <BookOpen className="size-2.5" /> {key}
            </span>
          ))}
          {d.memoryWrite && (
            <span title={`Writes "${d.memoryWrite}" to memory`} className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
              <Save className="size-2.5" /> {d.memoryWrite}
            </span>
          )}
        </div>
      )}
    </NodeChrome>
  );
};
