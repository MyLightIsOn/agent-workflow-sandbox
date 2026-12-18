'use client'

import React from 'react'
import { Lock, LockOpen, Plus, X } from 'lucide-react'
import { getAllModels } from '@/lib/providers/registry'
import type { CompareProvider } from '@/lib/execution/compare-runner'

interface CompareControlsProps {
  providers: CompareProvider[]
  onChange: (providers: CompareProvider[]) => void
}

const MAX_PROVIDERS = 4
const MIN_PROVIDERS = 2

export function CompareControls({ providers, onChange }: CompareControlsProps) {
  const allModels = getAllModels()

  const updateProvider = (index: number, update: Partial<CompareProvider>) => {
    const next = providers.map((p, i) => i === index ? { ...p, ...update } : p)
    onChange(next)
  }

  const addProvider = () => {
    if (providers.length >= MAX_PROVIDERS) return
    const firstUnused = allModels.find(m => !providers.some(p => p.model === `${m.provider}/${m.id}`))
    const model = firstUnused ? `${firstUnused.provider}/${firstUnused.id}` : allModels[0] ? `${allModels[0].provider}/${allModels[0].id}` : ''
    const displayName = firstUnused?.displayName ?? 'Model'
    onChange([...providers, { model, displayName, isLocked: false }])
  }

  const removeProvider = (index: number) => {
    if (providers.length <= MIN_PROVIDERS) return
    onChange(providers.filter((_, i) => i !== index))
  }

  const toggleLock = (index: number) => {
    // Lock toggles Ollama — find the first ollama model
    const ollamaModel = allModels.find(m => m.provider === 'ollama')
    const locked = !providers[index].isLocked
    const updates: Partial<CompareProvider> = { isLocked: locked }
    if (locked && ollamaModel) {
      updates.model = `ollama/${ollamaModel.id}`
      updates.displayName = ollamaModel.displayName
    }
    updateProvider(index, updates)
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {providers.map((p, i) => (
        <div
          key={i}
          className={`flex h-7 items-center gap-1 rounded-md border pl-1.5 pr-1 text-xs ${
            p.isLocked ? 'border-primary/50 bg-primary/10' : 'border-input bg-background/60'
          }`}
        >
          {/* Lock toggle (only on first pill) */}
          {i === 0 && (
            <button
              onClick={() => toggleLock(0)}
              aria-pressed={p.isLocked}
              className={`flex size-5 items-center justify-center rounded transition-colors ${
                p.isLocked ? 'text-primary' : 'text-muted-foreground/60 hover:text-foreground'
              }`}
              title={p.isLocked ? 'Unlock (Shadow Test off)' : 'Lock to local model (Shadow Test)'}
            >
              {p.isLocked ? <Lock className="size-3" /> : <LockOpen className="size-3" />}
            </button>
          )}

          {/* Model selector */}
          <select
            value={p.model}
            onChange={e => {
              const m = allModels.find(m => `${m.provider}/${m.id}` === e.target.value)
              updateProvider(i, { model: e.target.value, displayName: m?.displayName ?? e.target.value })
            }}
            disabled={p.isLocked}
            aria-label={`Model ${i + 1}`}
            className="bg-transparent text-foreground border-none outline-none text-xs max-w-40 disabled:opacity-60"
          >
            {allModels.map(m => (
              <option key={`${m.provider}/${m.id}`} value={`${m.provider}/${m.id}`}>
                {m.displayName}
              </option>
            ))}
          </select>

          {/* Remove pill */}
          {providers.length > MIN_PROVIDERS && (
            <button
              onClick={() => removeProvider(i)}
              aria-label={`Remove ${p.displayName}`}
              title="Remove"
              className="flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      ))}

      {/* Add provider */}
      {providers.length < MAX_PROVIDERS && (
        <button
          onClick={addProvider}
          className="flex h-7 items-center gap-1 rounded-md border border-dashed border-input px-2 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
        >
          <Plus className="size-3" /> Add model
        </button>
      )}
    </div>
  )
}
