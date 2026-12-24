'use client';
import React, { useEffect, useState } from 'react';
import { isDemo } from '@/lib/demo';
import { ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AgentNode } from '@/components/nodes/agent-node';
import type { AgentData } from '@/types/agent';
import { getAllModels } from '@/lib/providers';
import { getDefaultModel } from '@/lib/providers/default-model';
import { parseModel } from '@/lib/providers/model-id';
import { findModelConfig, hasKnownPrice, needsApiKey } from '@/lib/providers/model-lookup';
import { getApiKey } from '@/lib/storage/api-keys';
import { useWorkflowStore } from '@/lib/store/workflow-store';
import { MOCK_RESPONSE_SEPARATOR, formatMockResponses, parseMockResponses } from '@/lib/execution/mock-responses';
import { agentExecutor } from '@/lib/execution/executors/agent-executor';
import { registerNodeType } from '../registry';

function AgentPropertiesInner({
  data,
  onChange,
}: {
  data: AgentData;
  onChange: (patch: Partial<AgentData>) => void;
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const selectedId = useWorkflowStore(s => s.selectedId);
  const requestLive = useWorkflowStore(s => s.requestLive);
  const allModels = getAllModels();

  const modelsByProvider = allModels.reduce((acc, model) => {
    if (!acc[model.provider]) {
      acc[model.provider] = [];
    }
    acc[model.provider].push(model);
    return acc;
  }, {} as Record<string, typeof allModels>);

  const currentModel = data.model || getDefaultModel();
  const currentProvider = parseModel(currentModel)?.provider ?? currentModel;
  // A saved workflow can name a model the provider has since retired
  // (a free provider's models all count; an endpoint's are those its server listed)
  const unlisted = !findModelConfig(currentModel) && !hasKnownPrice(currentModel);
  const fixedTemperature = allModels.find(
    (m) => `${m.provider}/${m.id}` === currentModel,
  )?.fixedTemperature === true;
  // Read on the client only: keys live in localStorage
  const [missingKey, setMissingKey] = useState(false);
  useEffect(() => {
    setMissingKey(needsApiKey(currentProvider) && getApiKey(currentProvider) === '');
  }, [currentProvider]);
  const mode = data.mode || 'mock';
  const streaming = data.streaming || false;
  const temperature = data.temperature ?? 0.7;
  const maxTokens = data.maxTokens ?? 1000;

  return (
    <>
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Model</label>
        <select
          className="field"
          value={currentModel}
          onChange={(e) => onChange({ model: e.target.value })}
        >
          {unlisted && <option value={currentModel}>{currentModel} (not in the model list)</option>}
          {Object.entries(modelsByProvider).map(([provider, models]) => (
            <optgroup
              key={provider}
              label={provider.charAt(0).toUpperCase() + provider.slice(1)}
            >
              {models.map((model) => (
                <option key={model.id} value={`${provider}/${model.id}`}>
                  {model.displayName}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {unlisted && !isDemo() && (
          <div className="text-[11px] text-warning">
            This model is not in the app&apos;s list. It may have been retired by the provider; choose another before running live.
          </div>
        )}
        {missingKey && !isDemo() && (
          <div className={`text-[11px] ${mode === 'live' ? 'text-warning' : 'text-muted-foreground/80'}`}>
            No API key for {currentProvider}. {mode === 'live' ? 'This agent will fail until one is added in Settings.' : 'Add one in Settings to run this agent live.'}
          </div>
        )}
      </div>

      {isDemo() ? (
        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Mode</label>
          <div className="text-[11px] text-muted-foreground/80">
            Mock: returns a scripted reply. The demo calls no model.
          </div>
        </div>
      ) : (
        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Mode</label>
          <div className="grid h-8 grid-cols-2 rounded-md border border-input p-0.5" role="radiogroup" aria-label="Mode">
            {(['mock', 'live'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => {
                  // Going live costs money: the store asks first (see LiveConfirmDialog)
                  if (m === 'live' && mode !== 'live' && selectedId) requestLive([selectedId]);
                  else if (m !== 'live') onChange({ mode: m });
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
            {mode === 'live' ? 'Calls the provider API and tracks cost.' : 'Returns a canned response. No API calls.'}
          </div>
        </div>
      )}

      <div className="grid gap-1.5">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={streaming}
            onChange={(e) => onChange({ streaming: e.target.checked })}
            className="w-4 h-4 cursor-pointer"
          />
          <span className="text-xs text-muted-foreground">Streaming</span>
        </label>
      </div>

      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">System prompt <span className="text-muted-foreground/60">(optional)</span></label>
        <Textarea
          rows={2}
          value={data.systemPrompt || ''}
          onChange={(e) => onChange({ systemPrompt: e.target.value || undefined })}
          placeholder="The agent's role and standing instructions"
        />
        <div className="text-[11px] leading-snug text-muted-foreground/80">
          Sent as the system message, apart from the prompt and the input.
        </div>
      </div>

      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Prompt</label>
        <Textarea
          rows={5}
          value={data.prompt || ''}
          onChange={(e) => onChange({ prompt: e.target.value })}
          placeholder="Enter your prompt here..."
        />
      </div>

      {mode === 'mock' && (
        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Mock responses</label>
          <Textarea
            // Remount when another agent is selected or the script changes elsewhere
            key={formatMockResponses(data.mockResponses)}
            rows={4}
            defaultValue={formatMockResponses(data.mockResponses)}
            onBlur={(e) => {
              const responses = parseMockResponses(e.target.value);
              onChange({ mockResponses: responses.length > 0 ? responses : undefined });
            }}
            placeholder="Optional. What this agent replies in mock mode."
          />
          <p className="text-[11px] leading-snug text-muted-foreground">
            Put a line with only <code>{MOCK_RESPONSE_SEPARATOR}</code> between replies to give a different one on each
            pass of a loop; the last one repeats. Leave empty for a stock reply that says no model was called.
          </p>
        </div>
      )}

      <div className="border-t pt-3">
        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronRight className={`size-3.5 transition-transform ${showAdvanced ? 'rotate-90' : ''}`} />
          <span>Advanced Settings</span>
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-3">
            <div className="grid gap-1.5">
              <label className="text-xs text-muted-foreground">
                Temperature: {temperature.toFixed(1)}
              </label>
              <input
                type="range"
                min="0"
                max="2"
                step="0.1"
                value={temperature}
                onChange={(e) =>
                  onChange({ temperature: parseFloat(e.target.value) })
                }
                className="w-full h-2 bg-accent rounded-lg appearance-none cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>0 (Deterministic)</span>
                <span>2 (Creative)</span>
              </div>
              {fixedTemperature && (
                <div className="text-[11px] text-muted-foreground/80">
                  This model only runs at its default temperature, so this setting is not sent.
                </div>
              )}
            </div>

            <div className="grid gap-1.5">
              <label className="text-xs text-muted-foreground">Max Tokens</label>
              <Input
                type="number"
                min="1"
                max="100000"
                value={maxTokens}
                onChange={(e) =>
                  onChange({ maxTokens: parseInt(e.target.value) || 1000 })
                }
              />
            </div>
          </div>
        )}
      </div>

      <div className="border-t pt-3 space-y-3">
        <div className="text-xs font-medium text-foreground/80">Memory</div>

        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Read Keys (comma-separated)</label>
          <Input
            placeholder="key1, key2"
            value={(data.memoryRead ?? []).join(', ')}
            onChange={(e) => {
              const keys = e.target.value
                .split(',')
                .map((k) => k.trim())
                .filter((k) => k.length > 0);
              onChange({ memoryRead: keys });
            }}
          />
          <div className="text-[10px] text-muted-foreground">
            Keys to read from memory before execution
          </div>
        </div>

        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Write Key</label>
          <Input
            placeholder="result_key"
            value={data.memoryWrite ?? ''}
            onChange={(e) => onChange({ memoryWrite: e.target.value || undefined })}
          />
          <div className="text-[10px] text-muted-foreground">
            Key to write this agent&apos;s output into memory
          </div>
        </div>
      </div>
    </>
  );
}

const AgentProperties = ({
  data,
  onChange,
}: {
  data: Record<string, unknown>;
  onChange: (patch: Record<string, unknown>) => void;
}) => (
  <AgentPropertiesInner
    data={data as unknown as AgentData}
    onChange={onChange as (patch: Partial<AgentData>) => void}
  />
);

registerNodeType({
  type: 'agent',
  palette: {
    label: 'Agent',
    // The model is filled in when the node is dropped (see the viewport): it depends on the user's keys
    defaultData: { name: 'Agent' },
  },
  executor: agentExecutor,
  canvasComponent: AgentNode,
  propertiesComponent: AgentProperties,
});
