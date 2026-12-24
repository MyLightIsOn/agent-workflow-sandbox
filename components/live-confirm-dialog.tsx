'use client';

import React, { useMemo, useState } from 'react';
import { CircleDollarSign, TriangleAlert } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useWorkflowStore, setLiveWarningDismissed } from '@/lib/store/workflow-store';
import { priceLabel, summarizeLive, type LiveModelUse } from '@/lib/execution/live-summary';
import { unknownProviderMessage } from '@/lib/providers/model-lookup';
import { getApiKey } from '@/lib/storage/api-keys';

const PROVIDER_NAMES: Record<string, string> = {
  openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google AI', ollama: 'Ollama',
};
// Own entries only: an unknown provider may be named like something every object inherits
const providerName = (provider: string) =>
  Object.hasOwn(PROVIDER_NAMES, provider) ? PROVIDER_NAMES[provider] : provider;

function ModelRows({ uses }: { uses: LiveModelUse[] }) {
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {uses.map((use) => (
        <li key={use.model} className="px-3 py-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] font-medium text-foreground">
              {use.displayName} <span className="font-normal text-muted-foreground">· {providerName(use.provider)}</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{priceLabel(use)}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">{use.usedBy.join(', ')}</div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Shown before agents and LLM judges are switched to live (the toolbar switch,
 * or the Mode control of one agent or judge): what will be called, what it costs, and what would fail.
 */
export function LiveConfirmDialog() {
  const pending = useWorkflowStore(s => s.pendingLive);
  const nodes = useWorkflowStore(s => s.nodes);
  const confirmLive = useWorkflowStore(s => s.confirmLive);
  const cancelLive = useWorkflowStore(s => s.cancelLive);
  const setSettingsOpen = useWorkflowStore(s => s.setSettingsOpen);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const summary = useMemo(
    () => (pending ? summarizeLive(nodes, (provider) => getApiKey(provider) !== '', pending.nodeIds) : null),
    [pending, nodes],
  );

  if (!pending || !summary) return null;

  const agentCount = summary.agentModels.reduce((sum, m) => sum + m.usedBy.length, 0);
  const judgeCount = summary.judgeModels.reduce((sum, m) => sum + m.usedBy.length, 0);
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const what = agentCount + judgeCount === 1
    ? (agentCount === 1 ? 'this agent' : 'this LLM judge')
    : [agentCount > 0 && count(agentCount, 'agent'), judgeCount > 0 && count(judgeCount, 'LLM judge')]
        .filter(Boolean).join(' and ');

  const confirm = () => {
    if (dontShowAgain) setLiveWarningDismissed(true);
    confirmLive();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) cancelLive(); }}>
      <DialogContent className="w-[34rem] max-w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <CircleDollarSign className="size-5 text-warning" />
            <DialogTitle>Switch {what} to live?</DialogTitle>
          </div>
        </DialogHeader>

        <div className="space-y-4 text-[13px] leading-relaxed text-foreground/85">
          <p>
            In live mode each run calls the provider&apos;s API and is billed to your API key.
            The cost depends on how much text goes in and comes out, so it changes from run to run.
          </p>

          {summary.agentModels.length > 0 && (
            <div className="space-y-1.5">
              <div className="eyebrow">{agentCount === 1 ? 'This agent will call' : 'These agents will call'}</div>
              <ModelRows uses={summary.agentModels} />
            </div>
          )}

          {summary.judgeModels.length > 0 && (
            <div className="space-y-1.5">
              <div className="eyebrow">LLM judges</div>
              <ModelRows uses={summary.judgeModels} />
              <p className="text-[11px] text-muted-foreground">
                A router&apos;s judge is asked about each route in turn until one matches. A loop&apos;s judge is called on every pass.
              </p>
            </div>
          )}

          {(summary.missingKeys.length > 0 || summary.unknownProviders.length > 0) && (
            <div className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-1">
                {summary.missingKeys.length > 0 && (
                  <div>
                    No API key for {summary.missingKeys.map(providerName).join(', ')}. Nodes that use
                    {summary.missingKeys.length === 1 ? ' it' : ' them'} will fail until a key is added.
                  </div>
                )}
                {summary.unknownProviders.map((provider) => (
                  <div key={provider}>{unknownProviderMessage(provider)}</div>
                ))}
                <button
                  type="button"
                  className="underline underline-offset-2 hover:no-underline"
                  onClick={() => { cancelLive(); setSettingsOpen(true); }}
                >
                  Open Settings
                </button>
              </div>
            </div>
          )}

          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {summary.maxLoopIterations > 0 && (
              <li>Agents inside a loop are called once per iteration, up to {summary.maxLoopIterations} times a run.</li>
            )}
            <li>Compare mode runs the whole workflow once per model you compare.</li>
            <li>The console shows each call&apos;s cost and the run&apos;s total. Run Stats and History keep them.</li>
            <li>Cancel stops a run, but calls already made are still billed.</li>
            <li>You can switch back to mock at any time.</li>
          </ul>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="size-3.5 cursor-pointer"
            />
            Don&apos;t show this again
          </label>
          <div className="flex gap-2">
            <Button variant="outline" onClick={cancelLive}>Stay in mock</Button>
            <Button onClick={confirm}>Switch to live</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
