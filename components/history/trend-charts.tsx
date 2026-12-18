'use client';
import React, { useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  ResponsiveContainer,
  Legend, CartesianGrid } from 'recharts';

interface TrendPoint {
  started_at: number;
  total_cost: number | null;
  status: string;
}

interface ModelUsage {
  model: string;
  count: number;
}

interface TrendChartsProps {
  trend: TrendPoint[];
  statusCounts: { completed: number; error: number; cancelled: number };
  models: ModelUsage[];
}

const STATUS_COLORS: Record<string, string> = {
  completed: '#4fd597',
  error: '#f2695f',
  cancelled: '#ecd04f',
};

// Recharts needs literal colours: these mirror --primary and --muted-foreground
const ACCENT = '#f7a94a';
const MUTED = '#9aa0b0';
const AXIS_TICK = { fontSize: 10, fill: MUTED };
const AXIS_LINE = { stroke: 'rgba(255,255,255,0.1)' };
const TOOLTIP_PROPS = {
  contentStyle: {
    background: '#1f222b',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 8,
    fontSize: 12,
    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
  },
  labelStyle: { color: MUTED },
  itemStyle: { color: '#eceef2' },
  cursor: { fill: 'rgba(255,255,255,0.04)', stroke: 'rgba(255,255,255,0.12)' },
};

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function TrendCharts({ trend, statusCounts, models }: TrendChartsProps) {
  // `trend` arrives newest-first from the API (ordered by started_at DESC),
  // so .reverse() produces oldest-first for left-to-right display.
  const costData = useMemo(
    () =>
      [...trend]
        .reverse()
        .map((p) => ({
          date: formatDate(p.started_at),
          cost: p.total_cost ?? 0,
        })),
    [trend],
  );

  // Status breakdown for donut
  const statusData = useMemo(
    () =>
      [
        { name: 'Completed', value: statusCounts.completed, color: STATUS_COLORS.completed },
        { name: 'Error', value: statusCounts.error, color: STATUS_COLORS.error },
        { name: 'Cancelled', value: statusCounts.cancelled, color: STATUS_COLORS.cancelled },
      ].filter((d) => d.value > 0),
    [statusCounts],
  );

  // Model usage
  const modelData = useMemo(
    () =>
      models.map((m) => ({
        model: m.model.split('/').pop() ?? m.model, // shorten "openai/gpt-4o-mini" → "gpt-4o-mini"
        count: m.count,
      })),
    [models],
  );

  return (
    <div className="grid grid-cols-3 gap-3">
      {/* Cost over time */}
      <div className="bg-card border rounded-lg p-4">
        <div className="eyebrow mb-3">Cost Over Time (last 30 runs)</div>
        {costData.length === 0 ? (
          <div className="text-muted-foreground/70 text-sm h-32 flex items-center justify-center">No data</div>
        ) : (
          <ResponsiveContainer width="100%" height={150}>
            <LineChart data={costData}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="date" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
              <YAxis tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} tickFormatter={(v) => `$${v.toFixed(4)}`} width={52} />
              <Tooltip {...TOOLTIP_PROPS} formatter={(v: unknown) => [`$${typeof v === 'number' ? v.toFixed(4) : v}`, 'Cost']} />
              <Line type="monotone" dataKey="cost" stroke={ACCENT} dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Status breakdown */}
      <div className="bg-card border rounded-lg p-4">
        <div className="eyebrow mb-3">Status Breakdown</div>
        {statusData.length === 0 ? (
          <div className="text-muted-foreground/70 text-sm h-32 flex items-center justify-center">No data</div>
        ) : (
          <ResponsiveContainer width="100%" height={150}>
            <PieChart>
              <Pie
                data={statusData}
                cx="50%"
                cy="50%"
                innerRadius={38}
                outerRadius={54}
                paddingAngle={statusData.length > 1 ? 3 : 0}
                dataKey="value"
              >
                {statusData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} stroke="none" />
                ))}
              </Pie>
              <Tooltip {...TOOLTIP_PROPS} />
              <Legend iconSize={8} iconType="circle" wrapperStyle={{ fontSize: 11, color: MUTED }} />
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Model usage */}
      <div className="bg-card border rounded-lg p-4">
        <div className="eyebrow mb-3">Top Models Used</div>
        {modelData.length === 0 ? (
          <div className="text-muted-foreground/70 text-sm h-32 flex items-center justify-center">No data</div>
        ) : (
          <ResponsiveContainer width="100%" height={150}>
            <BarChart data={modelData} layout="vertical">
              <XAxis type="number" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
              <YAxis type="category" dataKey="model" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} width={90} />
              <Tooltip {...TOOLTIP_PROPS} />
              <Bar dataKey="count" fill={ACCENT} radius={[0, 3, 3, 0]} barSize={14} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
