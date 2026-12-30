import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { ModelPicker } from "../model-picker";
import { JudgeMode } from "./judge-mode";
import { useWorkflowStore } from "@/lib/store/workflow-store";
import { isDemo } from "@/lib/demo";
import { defaultScoreData } from "@/lib/score/defaults";
import { formatScore } from "@/lib/score/format";
import { ruleProblem } from "@/lib/score/rules";
import type { ScoreData, ScoreJudgeSettings, ScoreRule, ScoreScale } from "@/types/score";

const RULE_LABELS: Record<ScoreRule['type'], string> = {
  contains: 'Contains',
  regex: 'Matches regex',
  json: 'Is valid JSON',
  length: 'Length',
};

/** A rule of the given type with nothing filled in, keeping the id so the list keeps its place */
function emptyRule(id: string, type: ScoreRule['type']): ScoreRule {
  if (type === 'contains') return { id, type, text: '' };
  if (type === 'regex') return { id, type, pattern: '' };
  return { id, type };
}

/** A whole number from a number field, or undefined when it is empty or not one */
const wholeNumber = (text: string): number | undefined => {
  const value = Number(text);
  return text.trim() !== '' && Number.isInteger(value) && value >= 0 ? value : undefined;
};

function RuleFields({ rule, onChange }: { rule: ScoreRule; onChange: (rule: ScoreRule) => void }) {
  if (rule.type === 'contains') {
    return (
      <>
        <Input
          aria-label="Text to look for"
          placeholder="Text to look for"
          value={rule.text}
          onChange={(e) => onChange({ ...rule, text: e.target.value })}
        />
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={!!rule.caseSensitive}
            onChange={(e) => onChange({ ...rule, caseSensitive: e.target.checked })}
          />
          Match case
        </label>
      </>
    );
  }
  if (rule.type === 'regex') {
    return (
      <div className="grid grid-cols-[1fr_4rem] gap-2">
        <Input
          aria-label="Pattern"
          placeholder="Pattern"
          className="font-mono"
          value={rule.pattern}
          onChange={(e) => onChange({ ...rule, pattern: e.target.value })}
        />
        <Input
          aria-label="Flags"
          placeholder="Flags"
          className="font-mono"
          value={rule.flags ?? ''}
          onChange={(e) => onChange({ ...rule, flags: e.target.value || undefined })}
        />
      </div>
    );
  }
  if (rule.type === 'length') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Input
          type="number"
          min={0}
          aria-label="Minimum characters"
          placeholder="Min characters"
          value={rule.min ?? ''}
          onChange={(e) => onChange({ ...rule, min: wholeNumber(e.target.value) })}
        />
        <Input
          type="number"
          min={0}
          aria-label="Maximum characters"
          placeholder="Max characters"
          value={rule.max ?? ''}
          onChange={(e) => onChange({ ...rule, max: wholeNumber(e.target.value) })}
        />
      </div>
    );
  }
  return <div className="text-xs text-muted-foreground">The whole text must parse as JSON.</div>;
}

function LastScore({ data }: { data: ScoreData }) {
  const { lastScore, scoreError } = data;
  if (!lastScore && !scoreError) return null;
  return (
    <div className="space-y-1.5 border-t pt-3">
      <span className="text-xs font-medium text-foreground/90">Last score</span>
      {lastScore ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-medium text-foreground">{formatScore(lastScore)}</span>
            {lastScore.scale === '1-5' && (
              <span className={`rounded px-1.5 py-px text-[11px] ${lastScore.passed ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive'}`}>
                {lastScore.passed ? 'Pass' : 'Fail'}
              </span>
            )}
            {lastScore.mock && <span className="rounded bg-accent px-1 py-px text-[10px] uppercase text-muted-foreground">mock</span>}
          </div>
          {lastScore.reason && <div className="text-xs leading-relaxed text-muted-foreground break-words">{lastScore.reason}</div>}
        </>
      ) : (
        <>
          <div className="text-xs font-medium text-warning">Not scored</div>
          <div className="text-xs leading-relaxed text-muted-foreground break-words">{scoreError}</div>
        </>
      )}
    </div>
  );
}

export function ScoreProperties({
  data,
  onChange,
}: {
  data: ScoreData;
  onChange: (patch: Partial<ScoreData>) => void;
}) {
  const selectedId = useWorkflowStore(s => s.selectedId);
  const mode = data.mode === 'judge' ? 'judge' : 'rules';
  // A hand-written file may hold entries that are not rules at all
  const rules = Array.isArray(data.rules) ? data.rules.filter((rule) => typeof rule === 'object' && rule !== null) : [];
  // A node from an older or hand-written file may have no judge settings yet
  const judge: ScoreJudgeSettings = { ...defaultScoreData('').judge, ...data.judge };
  const judgeMode = judge.mode === 'live' && !isDemo() ? 'live' : 'mock';
  const passMark = judge.passMark ?? 3;

  const setJudge = (patch: Partial<ScoreJudgeSettings>) => onChange({ judge: { ...judge, ...patch } });
  const setRule = (next: ScoreRule) => onChange({ rules: rules.map((rule) => (rule.id === next.id ? next : rule)) });

  return (
    <div className="space-y-4">
      <div className="grid gap-1.5">
        <label className="text-xs text-muted-foreground">Score by</label>
        <select
          className="field"
          aria-label="Score by"
          value={mode}
          // Both sets of settings stay in the node, so switching back loses nothing
          onChange={(e) => onChange({ mode: e.target.value as ScoreData['mode'], ...(data.judge ? {} : { judge }) })}
        >
          <option value="rules">Rules</option>
          <option value="judge">LLM judge</option>
        </select>
        <div className="text-xs text-muted-foreground">
          {mode === 'rules'
            ? 'Checks the text without a model. It passes when every rule passes.'
            : 'A model grades the text against your rubric and gives its reason.'}
          {' '}The text is passed on unchanged either way.
        </div>
      </div>

      {mode === 'rules' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs text-muted-foreground font-medium">Rules</label>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => onChange({ rules: [...rules, emptyRule(crypto.randomUUID(), 'contains')] })}
            >
              <Plus className="w-3 h-3 mr-1" />
              Add rule
            </Button>
          </div>

          {rules.length === 0 ? (
            <div className="text-xs text-muted-foreground">No rules yet. The node fails until it has one.</div>
          ) : (
            rules.map((rule, index) => {
              const problem = ruleProblem(rule);
              return (
                <div key={rule.id} className="p-3 border rounded-lg space-y-2 bg-muted/40">
                  <div className="flex items-center gap-2">
                    <select
                      className="field flex-1"
                      aria-label={`Rule ${index + 1} type`}
                      value={rule.type}
                      onChange={(e) => setRule(emptyRule(rule.id, e.target.value as ScoreRule['type']))}
                    >
                      {(Object.keys(RULE_LABELS) as ScoreRule['type'][]).map((type) => (
                        <option key={type} value={type}>{RULE_LABELS[type]}</option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove rule ${index + 1}`}
                      onClick={() => onChange({ rules: rules.filter((r) => r.id !== rule.id) })}
                      className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                  <RuleFields rule={rule} onChange={setRule} />
                  {problem && <div className="text-xs text-destructive">{problem}</div>}
                </div>
              );
            })
          )}
        </div>
      )}

      {mode === 'judge' && (
        <>
          <JudgeMode
            mode={judgeMode}
            onMock={() => setJudge({ mode: 'mock' })}
            mockHint="Makes no model call. Gives the score chosen below."
          />

          <div className="grid gap-1.5">
            <label className="text-xs text-muted-foreground">Judge model</label>
            <ModelPicker
              key={selectedId}
              ariaLabel="Judge model"
              value={judge.model || ''}
              live={judgeMode === 'live'}
              onChange={(model) => setJudge({ model })}
            />
          </div>

          <div className="grid gap-1.5">
            <label className="text-xs text-muted-foreground">Rubric</label>
            <Textarea
              aria-label="Rubric"
              placeholder="What a good answer looks like, e.g. “Polite, answers the question, and offers a next step.”"
              value={judge.rubric}
              onChange={(e) => setJudge({ rubric: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5">
              <label className="text-xs text-muted-foreground">Scale</label>
              <select
                className="field"
                aria-label="Scale"
                value={judge.scale}
                // The mock score belongs to the scale it was chosen on
                onChange={(e) => setJudge({ scale: e.target.value as ScoreScale, mockValue: undefined })}
              >
                <option value="pass-fail">Pass / fail</option>
                <option value="1-5">1 to 5</option>
              </select>
            </div>
            {judge.scale === '1-5' && (
              <div className="grid gap-1.5">
                <label className="text-xs text-muted-foreground">Passes at</label>
                <select
                  className="field"
                  aria-label="Pass mark"
                  value={passMark}
                  onChange={(e) => setJudge({ passMark: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} or more</option>)}
                </select>
              </div>
            )}
          </div>

          {judgeMode === 'mock' && (
            <div className="grid gap-1.5">
              <label className="text-xs text-muted-foreground">Score in mock runs</label>
              <select
                className="field"
                aria-label="Score in mock runs"
                value={judge.mockValue ?? (judge.scale === 'pass-fail' ? 1 : passMark)}
                onChange={(e) => setJudge({ mockValue: Number(e.target.value) })}
              >
                {judge.scale === 'pass-fail'
                  ? [<option key={1} value={1}>Pass</option>, <option key={0} value={0}>Fail</option>]
                  : [1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          )}
        </>
      )}

      <LastScore data={data} />
    </div>
  );
}
