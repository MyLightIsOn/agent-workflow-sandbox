'use client';
import React from 'react';
import { useWorkflowStore } from '@/lib/store/workflow-store';
import type { ModelCall } from '@/types';
import { getModelConfig } from '@/lib/providers/pricing';
import { parseModel } from '@/lib/providers/model-id';

const ROLE_LABELS: Record<string, string> = { system: 'System', user: 'User', assistant: 'Assistant' };

function settings(call: ModelCall): string {
  // Such a model rejects a temperature, so the provider leaves the node's out
  const fixedTemperature = getModelConfig(parseModel(call.model)?.id ?? '')?.fixedTemperature === true;
  return [
    call.model,
    fixedTemperature ? 'temperature fixed by the model' : `temperature ${call.temperature ?? 'default'}`,
    `max tokens ${call.maxTokens ?? 'default'}`,
  ].join(' · ');
}

/**
 * What the selected node's model calls were given in the current (or last)
 * run: the exact messages, with model, temperature and max tokens. Shown for
 * agents and for routers and loops with an LLM judge; hidden until a run has
 * made a call.
 */
export function ModelCalls({ nodeId }: { nodeId: string }) {
  const runCalls = useWorkflowStore(s => s.runCalls);
  const calls = runCalls.filter(call => call.nodeId === nodeId);

  if (calls.length === 0) return null;

  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-foreground/90">Model input</span>
        <span className="text-[11px] text-muted-foreground">
          Last run · {calls.length} call{calls.length === 1 ? '' : 's'}
        </span>
      </div>
      {calls.map((call, index) => (
        // The latest call starts open; earlier ones (loop passes) are a click away
        <details key={call.id} open={index === calls.length - 1} className="rounded-md border border-border">
          <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-muted-foreground select-none">
            <span className="text-foreground/90">
              {calls.length > 1 ? `Call ${index + 1}` : 'Call'}
              {call.label ? ` · ${call.label}` : ''}
            </span>
            {call.mode === 'mock' && <span className="ml-1.5 rounded bg-accent px-1 py-px text-[10px] uppercase">mock</span>}
          </summary>
          <div className="space-y-2 border-t border-border p-2">
            <div className="font-mono text-[10px] leading-snug text-muted-foreground break-words">{settings(call)}</div>
            {call.mode === 'mock' && (
              <div className="text-[11px] leading-snug text-muted-foreground">
                Mock mode: this is what would be sent. No model was called.
              </div>
            )}
            {call.messages.length === 0 && (
              <div className="text-[11px] text-warning">No messages: the agent has no prompt and received no input.</div>
            )}
            {call.messages.map((message, i) => (
              <div key={i} className="space-y-1">
                <div className="eyebrow">{ROLE_LABELS[message.role] ?? message.role}</div>
                <pre className="max-h-48 overflow-auto rounded-md border border-border bg-background p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-foreground/85">
                  {message.content}
                </pre>
              </div>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
