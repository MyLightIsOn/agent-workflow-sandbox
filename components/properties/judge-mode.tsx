'use client';
import React from 'react';
import { useWorkflowStore } from '@/lib/store/workflow-store';
import { isDemo } from '@/lib/demo';

/**
 * Mock / Live control for an LLM judge (a router's, or a loop's break
 * condition). Going live costs money, so it goes through the store's warning,
 * as it does for an agent.
 */
export function JudgeMode({
  mode,
  onMock,
  mockHint,
}: {
  mode: 'mock' | 'live';
  onMock: () => void;
  /** What the judge does instead of calling its model */
  mockHint: string;
}) {
  const selectedId = useWorkflowStore(s => s.selectedId);
  const requestLive = useWorkflowStore(s => s.requestLive);

  if (isDemo()) {
    return (
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Judge mode</label>
        <div className="text-[11px] text-muted-foreground/80">Mock: the demo calls no model. {mockHint}</div>
      </div>
    );
  }

  return (
    <div className="grid gap-1.5">
      <label className="text-xs text-muted-foreground">Judge mode</label>
      <div className="grid h-8 grid-cols-2 rounded-md border border-input p-0.5" role="radiogroup" aria-label="Judge mode">
        {(['mock', 'live'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => {
              if (m === mode) return;
              if (m === 'live') { if (selectedId) requestLive([selectedId]); }
              else onMock();
            }}
            className={`rounded text-xs font-medium capitalize transition-colors ${
              mode === m
                ? m === 'live' ? 'bg-success/15 text-success' : 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="text-[11px] text-muted-foreground/80">
        {mode === 'live' ? 'Calls the judge model on every run and tracks cost.' : mockHint}
      </div>
    </div>
  );
}
