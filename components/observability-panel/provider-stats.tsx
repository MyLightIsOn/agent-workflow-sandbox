"use client"

import type { RunStats } from '@/types'
import { groupNodeStats } from '@/lib/stats/group-node-stats'

interface ProviderStatsProps {
  stats: RunStats
  /** When true, render the provider label header (compare mode). Hidden in single mode. */
  showHeader: boolean
}

function formatMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`
}

function formatTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
}

function formatCost(usd: number): string {
  if (usd === 0) return '$0.00'
  if (usd < 0.001) return `$${usd.toFixed(6)}`
  return `$${usd.toFixed(4)}`
}

export function ProviderStats({ stats, showHeader }: ProviderStatsProps) {
  const metrics: Array<{ label: string; value: string; detail?: string }> = [
    { label: 'Latency', value: formatMs(stats.totalLatencyMs) },
    {
      label: 'Tokens',
      value: formatTokens(stats.totalTokens),
      detail: `${formatTokens(stats.promptTokens)} in · ${formatTokens(stats.completionTokens)} out`,
    },
    { label: 'Cost', value: formatCost(stats.totalCostUsd) },
  ]

  return (
    <div className="flex min-w-64 flex-1 flex-col gap-3 px-4 py-3">
      {showHeader && (
        <div className="text-xs font-medium text-foreground truncate">{stats.provider || 'Single run'}</div>
      )}

      {/* Summary */}
      <div className="flex flex-wrap gap-x-10 gap-y-2">
        {metrics.map((m) => (
          <div key={m.label} className="flex flex-col">
            <span className="eyebrow">{m.label}</span>
            <span className="font-mono text-lg leading-tight text-foreground">{m.value}</span>
            {m.detail && <span className="font-mono text-[10.5px] text-muted-foreground">{m.detail}</span>}
          </div>
        ))}
      </div>

      {/* Per-node breakdown */}
      {stats.nodes.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-6 gap-y-1 border-t border-border pt-2.5">
          {groupNodeStats(stats.nodes).map((node) => (
            <div key={node.nodeId} className="flex items-center gap-2 text-xs">
              <span
                className={`size-1.5 shrink-0 rounded-full ${
                  node.status === 'completed'
                    ? 'bg-success'
                    : node.status === 'error'
                      ? 'bg-destructive'
                      : 'bg-muted-foreground/50'
                }`}
                title={node.status}
              />
              <span className="truncate text-foreground/80 flex-1">{node.nodeName}</span>
              {node.runs > 1 && (
                <span className="font-mono text-muted-foreground shrink-0" title={`Ran ${node.runs} times; latency and cost are totals`}>
                  ×{node.runs}
                </span>
              )}
              <span className="font-mono text-muted-foreground shrink-0">{formatMs(node.latencyMs)}</span>
              {node.costUsd > 0 && (
                <span className="font-mono text-muted-foreground shrink-0">{formatCost(node.costUsd)}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
