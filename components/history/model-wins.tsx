'use client';
import React, { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { parseModel } from '@/lib/providers/model-id';
import { cumulativeWinsByDay, winRate, winnersInOrder, type WinsSummary } from '@/lib/compare/wins';

// Recharts needs literal colours. These are for telling lines apart and are used nowhere else:
// a model keeps the colour of its place in the order of first wins. Checked against the card
// surface for contrast and for colour-blind separation between neighbours
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'];
// These mirror --muted-foreground and --card
const MUTED = '#9aa0b0';
const CARD = '#191b21';
const AXIS_TICK = { fontSize: 10, fill: MUTED };
const AXIS_LINE = { stroke: 'rgba(255,255,255,0.1)' };

/** A key that sorts, in the reader's time zone */
function dayOf(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** The ID without its provider, unless two models here share it */
function shortNames(models: string[]): Map<string, string> {
  const ids = models.map((model) => parseModel(model)?.id ?? model);
  return new Map(models.map((model, i) => [model, ids.indexOf(ids[i]) === ids.lastIndexOf(ids[i]) ? ids[i] : model]));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Which model won the saved compare runs: cumulative wins by day, and a table of wins, runs
 * entered and win rate. The table is also the chart's legend
 */
export function ModelWins({ wins }: { wins: WinsSummary }) {
  const names = useMemo(() => shortNames(wins.models.map((m) => m.model)), [wins.models]);
  // The first models to win get a line; a model with no win has no line to draw
  const colours = useMemo(
    () => new Map(winnersInOrder(wins.timeline).slice(0, SERIES.length).map((model, i) => [model, SERIES[i]])),
    [wins.timeline],
  );
  const drawn = useMemo(() => [...colours.keys()], [colours]);
  const data = useMemo(
    () => cumulativeWinsByDay(wins.timeline, drawn, dayOf).map((point) => ({ day: point.day, ...point.totals })),
    [wins.timeline, drawn],
  );

  // Nothing to say until two different models have been compared
  if (wins.decided + wins.undecided + wins.mock === 0) return null;

  const notCounted = [
    wins.undecided > 0 && `${plural(wins.undecided, 'run', 'runs')} with no Preferred lane`,
    wins.mock > 0 && plural(wins.mock, 'mock run', 'mock runs'),
  ].filter(Boolean).join(' and ');
  const winnersWithoutLine = wins.models.filter((m) => m.wins > 0 && !colours.has(m.model)).length;

  return (
    <section aria-label="Wins per model" className="bg-card border rounded-lg p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="eyebrow">Wins per model</div>
        <div className="text-xs text-muted-foreground">
          {plural(wins.decided, 'compare run', 'compare runs')} counted
          {notCounted && `. Not counted: ${notCounted}`}
        </div>
      </div>

      {wins.decided === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          {wins.undecided > 0
            ? 'No compare run has a winner yet. Open one with View and mark the lane you prefer: its model gets the win.'
            : 'A win is the Preferred lane of a compare run that called its models. In a mock run every lane gets the same scripted reply, so it has no winner.'}
        </p>
      ) : (
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6">
          <div>
            <div className="mb-1 text-xs text-muted-foreground">Wins so far, by day</div>
            <ResponsiveContainer width="100%" height={190}>
              <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="day"
                  tickFormatter={formatDay}
                  minTickGap={16}
                  padding={{ left: 12, right: 12 }}
                  tick={AXIS_TICK}
                  axisLine={AXIS_LINE}
                  tickLine={false}
                />
                <YAxis allowDecimals={false} domain={[0, 'auto']} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} width={28} />
                <Tooltip
                  cursor={{ stroke: 'rgba(255,255,255,0.12)' }}
                  content={({ active, payload, label }) => (active && payload?.length ? (
                    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg shadow-black/50">
                      <div className="mb-1 text-muted-foreground">{formatDay(String(label))}</div>
                      {[...payload].sort((a, b) => Number(b.value) - Number(a.value)).map((entry) => (
                        <div key={String(entry.dataKey)} className="flex items-center gap-2 text-foreground">
                          <span className="size-2 rounded-full" style={{ background: entry.color }} />
                          <span className="flex-1">{names.get(String(entry.dataKey))}</span>
                          <span className="pl-3 font-mono">{entry.value}</span>
                        </div>
                      ))}
                    </div>
                  ) : null)}
                />
                {drawn.map((model) => (
                  <Line
                    key={model}
                    dataKey={model}
                    type="linear"
                    stroke={colours.get(model)}
                    strokeWidth={2}
                    dot={{ r: 4, fill: colours.get(model), stroke: CARD, strokeWidth: 2 }}
                    activeDot={{ r: 5, stroke: CARD, strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="max-h-[214px] overflow-y-auto">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-card text-muted-foreground/80 text-[10.5px] uppercase tracking-[0.08em]">
                <tr>
                  <th scope="col" className="py-1.5 pr-3 text-left font-medium">Model</th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-medium">Wins</th>
                  <th scope="col" className="whitespace-nowrap py-1.5 pr-3 text-right font-medium" title="Counted compare runs the model was in">Runs entered</th>
                  <th scope="col" className="whitespace-nowrap py-1.5 text-right font-medium">Win rate</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {wins.models.map((m) => (
                  <tr key={m.model}>
                    <th scope="row" className="max-w-0 w-full py-2 pr-3 text-left font-medium text-foreground" title={m.model}>
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: colours.get(m.model) ?? 'transparent' }}
                        />
                        <span className="truncate">{names.get(m.model)}</span>
                      </div>
                    </th>
                    <td className="py-2 pr-3 text-right font-mono text-xs text-foreground">{m.wins}</td>
                    <td className="py-2 pr-3 text-right font-mono text-xs text-muted-foreground">{m.runs}</td>
                    <td className="py-2 text-right font-mono text-xs text-muted-foreground">{Math.round(winRate(m) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {winnersWithoutLine > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                The chart draws the first {SERIES.length} models to win.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
