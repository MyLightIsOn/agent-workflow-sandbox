import { getDefaultModel } from '@/lib/providers/default-model';
import { formatModel, parseModel } from '@/lib/providers/model-id';
import React from "react";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import type { LoopData, AlwaysBreakCondition, KeywordBreakCondition, LLMJudgeBreakCondition } from "@/types/loop";
import { getAllModels } from "@/lib/providers";
import { JudgeMode } from "./judge-mode";

interface LoopPropertiesProps {
  data: LoopData;
  onChange: (patch: Partial<LoopData>) => void;
}

export function LoopProperties({ data, onChange }: LoopPropertiesProps) {
  const maxIterations = data.maxIterations || 10;
  const breakConditionType = data.breakCondition?.type || 'always';

  // Get all available models for LLM judge
  const allModels = getAllModels();
  const modelsByProvider = allModels.reduce((acc, model) => {
    if (!acc[model.provider]) {
      acc[model.provider] = [];
    }
    acc[model.provider].push(model);
    return acc;
  }, {} as Record<string, typeof allModels>);

  // Handle break condition type change
  const handleBreakConditionTypeChange = (type: string) => {
    if (type === 'always') {
      const condition: AlwaysBreakCondition = { type: 'always' };
      onChange({ breakCondition: condition });
    } else if (type === 'keyword') {
      const condition: KeywordBreakCondition = {
        type: 'keyword',
        keywords: [],
        caseSensitive: false
      };
      onChange({ breakCondition: condition });
    } else if (type === 'llm-judge') {
      const parsed = parseModel(getDefaultModel());
      if (!parsed) return;
      const condition: LLMJudgeBreakCondition = {
        type: 'llm-judge',
        prompt: '',
        model: parsed.id,
        provider: parsed.provider,
        // A new LLM judge starts in mock, like a new agent
        mode: 'mock'
      };
      onChange({ breakCondition: condition });
    }
  };

  return (
    <div className="space-y-4">
      {/* Max Iterations */}
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Max Iterations</label>
        <Input
          type="number"
          min="1"
          max="100"
          value={maxIterations}
          onChange={(e) => {
            const value = parseInt(e.target.value) || 1;
            // Clamp value between 1 and 100
            const clampedValue = Math.max(1, Math.min(100, value));
            onChange({ maxIterations: clampedValue });
          }}
        />
        <div className="text-[11px] text-muted-foreground">
          Maximum number of loop iterations (1-100)
        </div>
      </div>

      {/* Break Condition Type */}
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Break Condition</label>
        <select
          className="field"
          value={breakConditionType}
          onChange={(e) => handleBreakConditionTypeChange(e.target.value)}
        >
          <option value="always">Always (max iterations only)</option>
          <option value="keyword">Keyword Match</option>
          <option value="llm-judge">LLM Judge</option>
        </select>
        <div className="text-[11px] text-muted-foreground">
          {breakConditionType === 'always' &&
            'Loop exits only when max iterations is reached'}
          {breakConditionType === 'keyword' &&
            'Loop exits early if output contains matching keywords'}
          {breakConditionType === 'llm-judge' &&
            'Loop exits based on LLM evaluation of the output'}
        </div>
      </div>

      {/* Keyword Condition */}
      {data.breakCondition?.type === 'keyword' && (
        <div className="grid gap-1.5">
          <label className="text-xs text-muted-foreground">Keywords (comma-separated)</label>
          <Input
            type="text"
            placeholder="e.g., COMPLETE, SUCCESS, DONE"
            value={data.breakCondition.keywords.join(', ')}
            onChange={(e) => {
              if (data.breakCondition && data.breakCondition.type === 'keyword') {
                const keywords = e.target.value
                  .split(',')
                  .map(k => k.trim())
                  .filter(k => k.length > 0);
                const updatedCondition: KeywordBreakCondition = {
                  ...data.breakCondition,
                  keywords
                };
                onChange({ breakCondition: updatedCondition });
              }
            }}
          />
          <div className="flex items-center gap-2 mt-1">
            <input
              type="checkbox"
              id="caseSensitive"
              checked={data.breakCondition.caseSensitive || false}
              onChange={(e) => {
                if (data.breakCondition && data.breakCondition.type === 'keyword') {
                  const updatedCondition: KeywordBreakCondition = {
                    ...data.breakCondition,
                    caseSensitive: e.target.checked
                  };
                  onChange({ breakCondition: updatedCondition });
                }
              }}
              className="w-4 h-4 cursor-pointer"
            />
            <label htmlFor="caseSensitive" className="text-xs text-muted-foreground cursor-pointer">
              Case sensitive
            </label>
          </div>
          <div className="text-[11px] text-muted-foreground">
            Loop will exit if the output contains any of these keywords
          </div>
        </div>
      )}

      {/* LLM Judge Condition */}
      {data.breakCondition?.type === 'llm-judge' && (
        <div className="space-y-3">
          <div className="grid gap-1.5">
            <label className="text-xs text-muted-foreground">Evaluation Prompt</label>
            <Textarea
              rows={4}
              placeholder="Analyze the output and respond with YES to continue looping or NO to exit..."
              value={data.breakCondition.prompt}
              onChange={(e) => {
                if (data.breakCondition && data.breakCondition.type === 'llm-judge') {
                  const updatedCondition: LLMJudgeBreakCondition = {
                    ...data.breakCondition,
                    prompt: e.target.value
                  };
                  onChange({ breakCondition: updatedCondition });
                }
              }}
            />
            <div className="text-[11px] text-muted-foreground">
              The LLM will evaluate the output and decide whether to continue looping
            </div>
          </div>

          <JudgeMode
            mode={data.breakCondition.mode ?? 'live'}
            onMock={() => {
              if (data.breakCondition?.type === 'llm-judge') {
                onChange({ breakCondition: { ...data.breakCondition, mode: 'mock' } });
              }
            }}
            mockHint="Makes no model call and never breaks: the loop runs to its iteration limit."
          />

          <div className="grid gap-1.5">
            <label className="text-xs text-muted-foreground">Model</label>
            <select
              className="field"
              value={formatModel(data.breakCondition.provider, data.breakCondition.model)}
              onChange={(e) => {
                if (data.breakCondition && data.breakCondition.type === 'llm-judge') {
                  const parsed = parseModel(e.target.value);
                  if (!parsed) return;
                  const updatedCondition: LLMJudgeBreakCondition = {
                    ...data.breakCondition,
                    provider: parsed.provider,
                    model: parsed.id
                  };
                  onChange({ breakCondition: updatedCondition });
                }
              }}
            >
              {Object.entries(modelsByProvider).map(([provider, models]) => (
                <optgroup
                  key={provider}
                  label={provider.charAt(0).toUpperCase() + provider.slice(1)}
                >
                  {models.map((model) => (
                    <option key={model.id} value={formatModel(provider, model.id)}>
                      {model.displayName}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <div className="text-[11px] text-muted-foreground">
              Model used to evaluate the break condition
            </div>
          </div>
        </div>
      )}

      {/* Current Iteration Display */}
      {data.currentIteration > 0 && (
        <div className="border rounded-lg p-3 bg-info/10 space-y-2">
          <div className="text-xs text-muted-foreground font-medium">Loop Status</div>
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Current Iteration:</span>
              <span className="text-foreground/80 font-medium">
                {data.currentIteration} / {maxIterations}
              </span>
            </div>
            {data.executedExit && (
              <div className="text-info font-medium">
                {data.exitReason === 'max-iterations'
                  ? 'Reached max iterations'
                  : data.exitReason === 'no-return'
                    ? 'Exited after one pass: nothing connects back to the loop'
                    : `Break condition met after ${data.currentIteration} iteration${data.currentIteration === 1 ? '' : 's'}`}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
