'use client';
import React, { useEffect, useState, useCallback } from 'react';
import { StatsBar } from '@/components/history/stats-bar';
import { TrendCharts } from '@/components/history/trend-charts';
import { ModelWins } from '@/components/history/model-wins';
import { RunTable } from '@/components/history/run-table';
import { RunDetailDrawer } from '@/components/history/run-detail-drawer';
import { ImportButton } from '@/components/history/import-button';
import { isDemo, REPO_URL } from '@/lib/demo';
import { copyLocalRatings } from '@/lib/annotation/copy-local';
import { EMPTY_WINS, type WinsSummary } from '@/lib/compare/wins';

interface StatsResponse {
  total: number;
  completed: number;
  error: number;
  cancelled: number;
  total_cost: number;
  avg_duration_ms: number;
  trend: Array<{ started_at: number; total_cost: number | null; status: string }>;
  models: Array<{ model: string; count: number }>;
  wins: WinsSummary;
}

const EMPTY_STATS: StatsResponse = {
  total: 0,
  completed: 0,
  error: 0,
  cancelled: 0,
  total_cost: 0,
  avg_duration_ms: 0,
  trend: [],
  models: [],
  wins: EMPTY_WINS,
};

/** The demo saves no runs: the address still works, and says why it is empty */
function DemoNotice() {
  return (
    <div className="px-6 py-8 max-w-6xl mx-auto space-y-2">
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Run History</h1>
      <p className="text-[13px] text-muted-foreground">
        Run history is not available in the demo. To keep a record of every run, with timing and cost,{' '}
        <a href={REPO_URL} className="text-primary hover:underline" target="_blank" rel="noreferrer">
          run the app on your own machine
        </a>
        .
      </p>
    </div>
  );
}

export default function HistoryPage() {
  return isDemo() ? <DemoNotice /> : <History />;
}

function History() {
  const [stats, setStats] = useState<StatsResponse>(EMPTY_STATS);
  const [statsLoading, setStatsLoading] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [tableKey, setTableKey] = useState(0);

  // `quiet` leaves what is on screen in place while the new numbers load
  const fetchStats = useCallback((quiet = false) => {
    if (!quiet) setStatsLoading(true);
    fetch('/api/runs/stats')
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(setStats)
      .catch(console.error)
      .finally(() => setStatsLoading(false));
  }, []);
  const refreshStats = useCallback(() => fetchStats(true), [fetchStats]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // Ratings given before they were kept in the database
  useEffect(() => {
    copyLocalRatings().catch(console.error);
  }, []);

  const handleImported = () => {
    fetchStats();
    setTableKey((k) => k + 1); // force RunTable to refetch
  };

  return (
    <div className="px-6 py-8 max-w-6xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Run History</h1>
          <p className="text-[13px] text-muted-foreground mt-0.5">Every run is saved locally with its timing, tokens and cost</p>
        </div>
        <ImportButton onImported={handleImported} />
      </div>

      {statsLoading ? (
        <div className="text-muted-foreground/70 text-sm">Loading…</div>
      ) : (
        <StatsBar stats={stats} />
      )}

      {!statsLoading && (
        <TrendCharts
          trend={stats.trend}
          statusCounts={{
            completed: stats.completed,
            error: stats.error,
            cancelled: stats.cancelled,
          }}
          models={stats.models}
        />
      )}

      {!statsLoading && <ModelWins wins={stats.wins ?? EMPTY_WINS} />}

      <RunTable key={tableKey} onView={(run) => setSelectedRunId(run.id)} onDeleted={refreshStats} />

      <RunDetailDrawer
        runId={selectedRunId}
        onClose={() => setSelectedRunId(null)}
        onPreferredChange={refreshStats}
      />
    </div>
  );
}
