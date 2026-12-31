'use client';
import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnnotationBar } from '@/components/annotation-bar';
import { DownloadRatingsButton } from '@/components/annotation-bar/download-ratings-button';
import { DiffOverlay, type DiffMode } from '@/components/compare-console/diff-overlay';
import { LanePromptDiff } from '@/components/history/lane-prompt-diff';
import { RunScores } from '@/components/history/run-scores';
import { laneText, otherOutputs, resultNodes } from '@/lib/compare/lane-output';
import { formatCost } from '@/lib/format-cost';
import type { CompareLane, Rating } from '@/types/compare-run';

const DIFF_MODES: { mode: DiffMode | 'off'; label: string }[] = [
  { mode: 'off', label: 'Diff off' },
  { mode: 'word', label: 'Word diff' },
  { mode: 'sentence', label: 'Sentence diff' },
];

interface CompareLanesProps {
  runId: string;
  lanes: CompareLane[];
  ratings: Rating[];
  /** The preferred lane was saved */
  onPreferredChange?: () => void;
}

/** The lanes of a saved compare run, side by side */
export function CompareLanes({ runId, lanes, ratings, onPreferredChange }: CompareLanesProps) {
  const results = resultNodes(lanes);
  const [resultId, setResultId] = useState(results[0]?.nodeId ?? '');
  const [diffMode, setDiffMode] = useState<DiffMode | 'off'>('off');
  // Positions in `lanes`
  const [diffPair, setDiffPair] = useState<[number, number]>([0, 1]);
  const [preferred, setPreferred] = useState(() => lanes.find((lane) => lane.preferred)?.index ?? null);
  const [savingPreferred, setSavingPreferred] = useState(false);

  const canDiff = lanes.length > 1;
  const showDiff = canDiff && diffMode !== 'off';

  // The buttons are off while a request is out, so a failed one never undoes a later click
  const togglePreferred = async (index: number) => {
    const previous = preferred;
    const next = previous === index ? null : index;
    setPreferred(next);
    setSavingPreferred(true);
    try {
      const res = await fetch(`/api/runs/${runId}/preferred`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lane: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onPreferredChange?.();
    } catch (error) {
      console.error('Preferred lane not saved', error);
      setPreferred(previous);
    } finally {
      setSavingPreferred(false);
    }
  };

  const lanePicker = (label: string, value: number, onPick: (position: number) => void) => (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onPick(Number(e.target.value))}
      className="field w-auto max-w-48"
    >
      {lanes.map((lane, position) => (
        // Numbered, because two lanes can have the same model
        <option key={lane.index} value={position}>{position + 1}. {lane.displayName}</option>
      ))}
    </select>
  );

  return (
    <div>
      <LanePromptDiff lanes={lanes} />
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="eyebrow">Lanes ({lanes.length})</div>
        <DownloadRatingsButton />
        {results.length > 1 && (
          <select
            aria-label="Result node"
            value={resultId}
            onChange={(e) => setResultId(e.target.value)}
            className="field w-auto max-w-48"
          >
            {results.map((node) => (
              <option key={node.nodeId} value={node.nodeId}>{node.nodeName || 'Result'}</option>
            ))}
          </select>
        )}
        {canDiff && (
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {showDiff && lanes.length > 2 && (
              <>
                {lanePicker('Base lane', diffPair[0], (position) => setDiffPair([position, diffPair[1]]))}
                {lanePicker('Lane to compare', diffPair[1], (position) => setDiffPair([diffPair[0], position]))}
              </>
            )}
            {DIFF_MODES.map(({ mode, label }) => (
              <button
                key={mode}
                type="button"
                aria-pressed={diffMode === mode}
                onClick={() => setDiffMode(mode)}
                className={`px-2 py-1 rounded text-xs transition-colors ${
                  diffMode === mode ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {showDiff && (
        <div className="mb-3 h-80 overflow-hidden rounded-lg border bg-background/50">
          <DiffOverlay
            mode={diffMode}
            leftOutput={laneText(lanes[diffPair[0]], resultId)}
            rightOutput={laneText(lanes[diffPair[1]], resultId)}
            flipped={false}
          />
        </div>
      )}

      {/* The columns stay while a diff is on, without their text, so ratings being typed are kept */}
      <div className="flex gap-3 overflow-x-auto pb-1">
        {lanes.map((lane, position) => (
          <LaneColumn
            key={lane.index}
            lane={lane}
            label={`Lane ${position + 1}: ${lane.displayName}`}
            shownNodeId={resultId || null}
            text={showDiff ? null : laneText(lane, resultId)}
            preferred={preferred === lane.index}
            preferredDisabled={savingPreferred}
            onTogglePreferred={() => togglePreferred(lane.index)}
          >
            <AnnotationBar
              runId={runId}
              lane={lane.index}
              initial={ratings.find((rating) => rating.lane === lane.index) ?? null}
            />
          </LaneColumn>
        ))}
      </div>
    </div>
  );
}

interface LaneColumnProps {
  lane: CompareLane;
  /** Numbered, because two lanes can have the same model */
  label: string;
  /** The node `text` is from, or null when no lane has an output */
  shownNodeId: string | null;
  /** The shown node's text, or null while the diff shows it */
  text: string | null;
  preferred: boolean;
  preferredDisabled: boolean;
  onTogglePreferred: () => void;
  /** The lane's rating */
  children: React.ReactNode;
}

function LaneColumn({ lane, label, shownNodeId, text, preferred, preferredDisabled, onTogglePreferred, children }: LaneColumnProps) {
  const [othersOpen, setOthersOpen] = useState(false);
  const others = otherOutputs(lane, shownNodeId);

  return (
    <section aria-label={label} className="flex min-w-[270px] flex-1 flex-col gap-2 rounded-lg border p-3">
      <div>
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground" title={lane.displayName}>{lane.displayName}</span>
          {lane.mode !== 'live' && (
            <span
              className="shrink-0 rounded-full bg-info/15 px-2 py-0.5 text-[11px] font-medium text-info"
              title={lane.mode === 'mock' ? 'No model was called' : 'Some agents or judges were in mock mode'}
            >
              {lane.mode === 'mock' ? 'mock' : 'part mock'}
            </span>
          )}
        </div>
        <div className="truncate font-mono text-xs text-muted-foreground" title={lane.model}>{lane.model}</div>
      </div>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className={`font-medium ${lane.status === 'error' ? 'text-destructive' : 'text-success'}`}>{lane.status}</span>
        <span>{formatCost(lane.costUsd)}</span>
        <span>{(lane.latencyMs / 1000).toFixed(1)}s</span>
      </div>
      {lane.error && (
        <div className="max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-xs text-destructive">{lane.error}</div>
      )}

      {/* What the lane's Score nodes gave, above what they graded */}
      <RunScores scores={lane.scores ?? []} />

      {text !== null && (text ? (
        <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-xs text-foreground/80">
          {text}
        </pre>
      ) : (
        <div className="text-xs text-muted-foreground">No output</div>
      ))}

      {others.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={othersOpen}
            onClick={() => setOthersOpen((open) => !open)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            Other outputs ({others.length})
            <ChevronDown className={`size-3 transition-transform ${othersOpen ? 'rotate-180' : ''}`} />
          </button>
          {othersOpen && others.map((output) => (
            <div key={output.nodeId} className="mt-2">
              <div className="text-xs font-medium text-foreground/90">{output.nodeName}</div>
              <pre className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 px-3 py-2 text-xs text-foreground/80">
                {output.output || '(empty)'}
              </pre>
            </div>
          ))}
        </div>
      )}

      {/* At the bottom, so the ratings line up across lanes */}
      <div className="mt-auto space-y-2">
        {children}
        <button
          type="button"
          aria-label={`Preferred, ${label}`}
          aria-pressed={preferred}
          disabled={preferredDisabled}
          onClick={onTogglePreferred}
          className={`inline-flex h-7 items-center rounded-md border border-input px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            preferred ? 'bg-primary/15 text-primary' : 'text-foreground/90 hover:bg-accent'
          }`}
        >
          Preferred
        </button>
      </div>
    </section>
  );
}
