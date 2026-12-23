import React from "react";
import { isDemo } from '@/lib/demo';
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import type { RouterData, Route, KeywordCondition, SentimentCondition, LLMJudgeCondition, JSONFieldCondition } from "@/types/router";
import { Plus, Trash2 } from "lucide-react";
import { getAllModels } from "@/lib/providers";
import { JudgeMode } from "./judge-mode";

export function RouterProperties({
  data,
  onChange,
}: {
  data: RouterData;
  onChange: (patch: Partial<RouterData>) => void;
}) {
  const models = getAllModels();

  const addRoute = () => {
    let condition: KeywordCondition | SentimentCondition | LLMJudgeCondition | JSONFieldCondition;

    if (data.strategy === 'keyword') {
      condition = { type: 'keyword', keywords: [], matchMode: 'any', caseSensitive: false };
    } else if (data.strategy === 'sentiment') {
      condition = { type: 'sentiment', targetSentiment: 'positive', threshold: 0.5 };
    } else if (data.strategy === 'llm-judge') {
      condition = { type: 'llm-judge', judgePrompt: '' };
    } else {
      condition = { type: 'json-field', field: '', operator: 'equals', value: '' };
    }

    const newRoute: Route = {
      id: crypto.randomUUID(),
      label: `Route ${(data.routes?.length || 0) + 1}`,
      condition
    };

    onChange({
      routes: [...(data.routes || []), newRoute]
    });
  };

  const removeRoute = (routeId: string) => {
    onChange({
      routes: data.routes?.filter(r => r.id !== routeId) || []
    });
  };

  const updateRoute = (routeId: string, updates: Partial<Route>) => {
    onChange({
      routes: data.routes?.map(r =>
        r.id === routeId ? { ...r, ...updates } : r
      ) || []
    });
  };

  const updateKeywordCondition = (routeId: string, updates: Partial<KeywordCondition>) => {
    const route = data.routes?.find(r => r.id === routeId);
    if (route && route.condition.type === 'keyword') {
      updateRoute(routeId, {
        condition: { ...route.condition, ...updates }
      });
    }
  };

  const updateSentimentCondition = (routeId: string, updates: Partial<SentimentCondition>) => {
    const route = data.routes?.find(r => r.id === routeId);
    if (route && route.condition.type === 'sentiment') {
      updateRoute(routeId, {
        condition: { ...route.condition, ...updates }
      });
    }
  };

  const updateLLMJudgeCondition = (routeId: string, updates: Partial<LLMJudgeCondition>) => {
    const route = data.routes?.find(r => r.id === routeId);
    if (route && route.condition.type === 'llm-judge') {
      updateRoute(routeId, {
        condition: { ...route.condition, ...updates }
      });
    }
  };

  const updateJSONFieldCondition = (routeId: string, updates: Partial<JSONFieldCondition>) => {
    const route = data.routes?.find(r => r.id === routeId);
    if (route && route.condition.type === 'json-field') {
      updateRoute(routeId, {
        condition: { ...route.condition, ...updates }
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Strategy Selector */}
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Routing Strategy</label>
        <select
          className="field"
          value={data.strategy}
          onChange={(e) => {
            const newStrategy = e.target.value as 'keyword' | 'sentiment' | 'llm-judge' | 'json-field';
            onChange({
              strategy: newStrategy,
              // Reset routes when changing strategy
              routes: [],
              // A new LLM judge starts in mock, like a new agent
              ...(newStrategy === 'llm-judge' ? { judgeMode: 'mock' as const, mockRoute: undefined } : {}),
            });
          }}
        >
          <option value="keyword">Keyword Matching</option>
          <option value="sentiment">Sentiment Analysis</option>
          <option value="llm-judge">LLM Judge</option>
          <option value="json-field">JSON Field</option>
        </select>
        <div className="text-xs text-muted-foreground">
          {data.strategy === 'keyword'
            ? 'Route based on keyword presence in input'
            : data.strategy === 'sentiment'
            ? 'Route based on sentiment classification'
            : data.strategy === 'llm-judge'
            ? (isDemo() ? 'Route based on LLM classification (in the demo, the route picked for mock runs)' : 'Route based on LLM classification (requires API key)')
            : 'Route based on JSON field value comparison'}
        </div>
      </div>

      {data.strategy === 'llm-judge' && (
        <JudgeMode
          mode={data.judgeMode ?? 'live'}
          onMock={() => onChange({ judgeMode: 'mock' })}
          mockHint="Makes no model call. Takes the route chosen below."
        />
      )}

      {data.strategy === 'llm-judge' && (data.judgeMode ?? 'live') === 'mock' && (
        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Route taken in mock mode</label>
          <select
            className="field"
            value={data.mockRoute && (data.mockRoute === 'default' || data.routes?.some(r => r.id === data.mockRoute)) ? data.mockRoute : (data.routes?.[0]?.id ?? '')}
            onChange={(e) => onChange({ mockRoute: e.target.value })}
          >
            {(data.routes ?? []).map((route) => (
              <option key={route.id} value={route.id}>{route.label}</option>
            ))}
            {data.defaultRoute && <option value="default">Default route</option>}
          </select>
        </div>
      )}

      {/* LLM Judge Model Selector */}
      {data.strategy === 'llm-judge' && (
        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Judge Model</label>
          <select
            className="field"
            value={data.judgeModel || ''}
            onChange={(e) => onChange({ judgeModel: e.target.value })}
          >
            <option value="">Select a model...</option>
            {models.map((model) => (
              <option key={model.id} value={`${model.provider}/${model.id}`}>
                {model.displayName}
              </option>
            ))}
          </select>
          <div className="text-xs text-muted-foreground">
            The LLM model used to classify inputs for all routes
          </div>
        </div>
      )}

      {/* Routes */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs text-muted-foreground font-medium">Routes</label>
          <Button
            size="sm"
            variant="outline"
            onClick={addRoute}
            className="h-7 text-xs"
          >
            <Plus className="w-3 h-3 mr-1" />
            Add Route
          </Button>
        </div>

        {data.routes && data.routes.length > 0 ? (
          <div className="space-y-3">
            {data.routes.map((route) => (
              <div key={route.id} className="p-3 border rounded-lg space-y-2 bg-muted/40">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <Input
                      placeholder="Route label"
                      value={route.label}
                      onChange={(e) => updateRoute(route.id, { label: e.target.value })}
                      className="font-medium"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeRoute(route.id)}
                    className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>

                {/* Keyword Condition */}
                {route.condition.type === 'keyword' && (
                  <div className="space-y-2">
                    <div className="grid gap-1.5">
                      <label className="text-xs text-muted-foreground">Keywords (comma-separated)</label>
                      <Input
                        placeholder="urgent, priority, critical"
                        value={route.condition.keywords.join(', ')}
                        onChange={(e) => {
                          const keywords = e.target.value
                            .split(',')
                            .map(k => k.trim())
                            .filter(k => k.length > 0);
                          updateKeywordCondition(route.id, { keywords });
                        }}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <label className="text-xs text-muted-foreground">Match Mode</label>
                      <select
                        className="field"
                        value={route.condition.matchMode}
                        onChange={(e) =>
                          updateKeywordCondition(route.id, {
                            matchMode: e.target.value as 'any' | 'all'
                          })
                        }
                      >
                        <option value="any">Any (OR)</option>
                        <option value="all">All (AND)</option>
                      </select>
                      <div className="text-xs text-muted-foreground">
                        {route.condition.matchMode === 'any'
                          ? 'Matches if any keyword is found'
                          : 'Matches only if all keywords are found'}
                      </div>
                    </div>
                  </div>
                )}

                {/* Sentiment Condition */}
                {route.condition.type === 'sentiment' && (
                  <div className="space-y-2">
                    <div className="grid gap-1.5">
                      <label className="text-xs text-muted-foreground">Target Sentiment</label>
                      <select
                        className="field"
                        value={route.condition.targetSentiment}
                        onChange={(e) =>
                          updateSentimentCondition(route.id, {
                            targetSentiment: e.target.value as 'positive' | 'negative' | 'neutral'
                          })
                        }
                      >
                        <option value="positive">Positive</option>
                        <option value="negative">Negative</option>
                        <option value="neutral">Neutral</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* LLM Judge Condition */}
                {route.condition.type === 'llm-judge' && (
                  <div className="space-y-2">
                    <div className="grid gap-1.5">
                      <label className="text-xs text-muted-foreground">Judge Prompt</label>
                      <Textarea
                        placeholder={`Classify if this input is about "${route.label}". Respond with "${route.label}" if it matches, or "none" if it doesn't.`}
                        value={route.condition.judgePrompt}
                        onChange={(e) =>
                          updateLLMJudgeCondition(route.id, {
                            judgePrompt: e.target.value
                          })
                        }
                        className="text-sm min-h-[80px]"
                      />
                      <div className="text-xs text-muted-foreground">
                        Instructions for the LLM judge. The LLM will be asked to respond with &quot;{route.label}&quot; if the input matches this route.
                      </div>
                    </div>
                  </div>
                )}

                {/* JSON Field Condition */}
                {route.condition.type === 'json-field' && (
                  <div className="space-y-2">
                    <div className="grid gap-1.5">
                      <label className="text-xs text-muted-foreground">Field Path</label>
                      <Input
                        placeholder="status (or nested: user.name)"
                        value={route.condition.field}
                        onChange={(e) =>
                          updateJSONFieldCondition(route.id, {
                            field: e.target.value
                          })
                        }
                      />
                      <div className="text-xs text-muted-foreground">
                        JSON field to extract. Use dot notation for nested fields (e.g., &quot;user.name&quot;)
                      </div>
                    </div>
                    <div className="grid gap-1.5">
                      <label className="text-xs text-muted-foreground">Operator</label>
                      <select
                        className="field"
                        value={route.condition.operator}
                        onChange={(e) =>
                          updateJSONFieldCondition(route.id, {
                            operator: e.target.value as 'equals' | 'contains' | 'gt' | 'lt'
                          })
                        }
                      >
                        <option value="equals">Equals</option>
                        <option value="contains">Contains</option>
                        <option value="gt">Greater Than (&gt;)</option>
                        <option value="lt">Less Than (&lt;)</option>
                      </select>
                      <div className="text-xs text-muted-foreground">
                        {route.condition.operator === 'equals'
                          ? 'Exact match (case-insensitive)'
                          : route.condition.operator === 'contains'
                          ? 'Substring match (case-insensitive)'
                          : route.condition.operator === 'gt'
                          ? 'Numeric comparison (field > value)'
                          : 'Numeric comparison (field < value)'}
                      </div>
                    </div>
                    <div className="grid gap-1.5">
                      <label className="text-xs text-muted-foreground">Value</label>
                      <Input
                        placeholder={route.condition.operator === 'gt' || route.condition.operator === 'lt' ? '10' : 'urgent'}
                        value={route.condition.value}
                        onChange={(e) =>
                          updateJSONFieldCondition(route.id, {
                            value: e.target.value
                          })
                        }
                      />
                      <div className="text-xs text-muted-foreground">
                        Value to compare against
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-muted-foreground/70 text-center py-4 border rounded-lg border-dashed">
            No routes configured. Click &quot;Add Route&quot; to create one.
          </div>
        )}
      </div>

      {/* Default Route */}
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground flex items-center gap-1">
          <input
            type="checkbox"
            checked={!!data.defaultRoute}
            onChange={(e) => onChange({ defaultRoute: e.target.checked ? 'default' : undefined })}
            className="rounded"
          />
          Enable default route (fallback)
        </label>
        <div className="text-xs text-muted-foreground">
          If enabled, execution continues via default output when no routes match
        </div>
      </div>
    </div>
  );
}
