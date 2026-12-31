"use client"

import { X } from 'lucide-react'
import type { RunStats } from '@/types'
import { ProviderStats } from './provider-stats'

interface ObservabilityPanelProps {
  stats: RunStats[]
  isOpen: boolean
  onClose: () => void
}

export function ObservabilityPanel({ stats, isOpen, onClose }: ObservabilityPanelProps) {
  if (!isOpen || stats.length === 0) return null

  const showHeaders = stats.length > 1

  return (
    <div className="border-b border-border">
      <div className="flex h-9 items-center justify-between px-4 border-b border-border">
        <span className="eyebrow">Run stats</span>
        <button
          onClick={onClose}
          className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="Close stats panel"
        >
          <X size={14} />
        </button>
      </div>
      <div className="flex max-h-44 overflow-auto divide-x divide-border bg-background/50">
        {stats.map((s, lane) => (
          // By position: two lanes can have the same model, or be two versions with one number
          <ProviderStats key={lane} stats={s} showHeader={showHeaders} />
        ))}
      </div>
    </div>
  )
}
