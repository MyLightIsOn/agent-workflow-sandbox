'use client';
import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { MarkdownOutput } from '@/components/markdown-output';
import { ResultNode } from '@/components/nodes/result-node';
import type { OutputData } from '@/types/output';
import { resultExecutor } from '@/lib/execution/executors/result-executor';
import { registerNodeType } from '../registry';

const ResultProperties = ({
  data,
  onChange,
}: {
  data: Record<string, unknown>;
  onChange: (patch: Record<string, unknown>) => void;
}) => {
  const d = data as unknown as OutputData;
  // Model output is usually markdown; "Raw" shows the exact text
  const [view, setView] = useState<'rendered' | 'raw'>('rendered');
  return (
    <>
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Label</label>
        <Input
          value={d.name || 'Output'}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </div>
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs text-muted-foreground">Output</label>
          {d.preview && (
            <div className="flex gap-0.5 rounded-md border border-border p-0.5 text-[11px]">
              {(['rendered', 'raw'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setView(option)}
                  aria-pressed={view === option}
                  className={`rounded px-1.5 py-0.5 capitalize transition-colors ${view === option ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
        </div>
        {d.preview && view === 'rendered' ? (
          <div className="max-h-80 overflow-auto rounded-md border border-input bg-muted/40 p-3">
            <MarkdownOutput source={d.preview} />
          </div>
        ) : (
          <Textarea
            rows={12}
            value={d.preview || (d.empty ? '(Nothing reached this node in the last run)' : '(No output yet)')}
            readOnly
            className="font-mono text-xs bg-muted/40 resize-none"
            placeholder="Output will appear here after execution..."
          />
        )}
        {d.preview && (
          <div className="text-[10px] text-muted-foreground">
            {d.preview.length.toLocaleString()} characters
          </div>
        )}
      </div>
    </>
  );
};

registerNodeType({
  type: 'result',
  palette: {
    label: 'Result',
    defaultData: { name: 'Result' },
  },
  executor: resultExecutor,
  canvasComponent: ResultNode,
  propertiesComponent: ResultProperties,
});
