'use client'

import React from 'react'
import { Lock, LockOpen, Plus, X } from 'lucide-react'
import { ModelPicker } from '@/components/model-picker'
import { formatModel } from '@/lib/providers/model-id'
import { modelLabel } from '@/lib/providers/model-picker'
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
    const listed = allModels.map(m => formatModel(m.provider, m.id))
    const model = listed.find(m => !providers.some(p => p.model === m)) ?? listed[0] ?? ''
    onChange([...providers, { model, displayName: modelLabel(model), isLocked: false }])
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
      updates.model = formatModel('ollama', ollamaModel.id)
      updates.displayName = modelLabel(updates.model)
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
          <ModelPicker
            compact
            live
            ariaLabel={`Model ${i + 1}`}
            value={p.model}
            onChange={model => updateProvider(i, { model, displayName: modelLabel(model) })}
            disabled={p.isLocked}
          />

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
