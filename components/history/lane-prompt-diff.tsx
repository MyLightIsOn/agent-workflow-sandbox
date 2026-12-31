import React from 'react'
import { TextBlock } from '@/components/prompt-versions/text-block'
import { laneVersions } from '@/lib/compare/lane-versions'
import type { PromptDiff } from '@/lib/prompt-versions/entries'
import type { CompareLane } from '@/types/compare-run'

/** For a saved compare of two prompt versions: whose prompt it was, and how the two wordings differ. Nothing for a compare of models */
export function LanePromptDiff({ lanes }: { lanes: CompareLane[] }) {
  const found = laneVersions(lanes)
  if (!found) return null
  const { agentName, left, right, diff } = found
  const sides = (tokens: PromptDiff['prompt']) => ({ ...tokens, leftLabel: left.label, rightLabel: right.label })

  return (
    <div className="mb-4">
      <div className="mb-2 text-sm font-medium text-foreground">Versions of {agentName}</div>
      <details className="rounded-lg border p-3" open>
        <summary className="eyebrow cursor-pointer">Prompt diff</summary>
        <div className="mt-3 space-y-3">
          {diff.systemPrompt && <TextBlock title="System prompt" plain="" sides={sides(diff.systemPrompt)} />}
          <TextBlock title="Prompt" plain="" sides={sides(diff.prompt)} />
        </div>
      </details>
    </div>
  )
}
