import React from 'react';
import { formatScore } from '@/lib/score/format';
import type { Score } from '@/types/score';

/** What the Score nodes of a run, a lane or a batch row gave: the score, pass or fail, and the reason */
export function RunScores({ scores }: { scores: Score[] }) {
  if (scores.length === 0) return null;
  return (
    <div>
      <div className="eyebrow mb-2">Scores</div>
      <div className="space-y-2">
        {scores.map((score) => (
          <div key={score.nodeId} className="rounded-lg border px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium text-foreground">{score.nodeName}</span>
              {score.scale === '1-5' && <span className="font-mono text-xs text-foreground/90">{formatScore(score)}</span>}
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${score.passed ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive'}`}>
                {score.passed ? 'Pass' : 'Fail'}
              </span>
              {score.mock && (
                <span className="rounded bg-accent px-1 py-px text-[10px] uppercase text-muted-foreground" title="A mock judge gave this score: no model was called">
                  mock
                </span>
              )}
              <span className="ml-auto font-mono text-[11px] text-muted-foreground">{score.model ?? 'rules'}</span>
            </div>
            {score.reason && <div className="mt-1 text-xs leading-relaxed text-muted-foreground break-words">{score.reason}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
