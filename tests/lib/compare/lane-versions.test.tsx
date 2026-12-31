import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LanePromptDiff } from '@/components/history/lane-prompt-diff'
import { laneVersions } from '@/lib/compare/lane-versions'
import type { CompareLane, LaneVersion } from '@/types/compare-run'

const lane = (index: number, displayName: string, version?: LaneVersion): CompareLane => ({
  index, model: 'openai/x', displayName, status: 'completed', mode: 'mock', latencyMs: 0,
  promptTokens: 0, completionTokens: 0, costUsd: 0, agentCount: 1, preferred: false, outputs: [],
  ...(version ? { version } : {}),
})
const version = (prompt: string, rest: Partial<LaneVersion> = {}): LaneVersion =>
  ({ agentId: 'a', agentName: 'Summariser', number: 1, versionId: 'x', edited: false, prompt, ...rest })

const versionRun = [
  lane(0, 'v1', version('three bullet points')),
  lane(1, 'v2, edited', version('five bullet points', { number: 2, versionId: undefined, edited: true, systemPrompt: 'Be brief.' })),
]

describe('laneVersions', () => {
  it('names an agent whose saved name is empty', () => {
    const lanes = [lane(0, 'v1', version('a', { agentName: '' })), lane(1, 'v2', version('b', { agentName: '' }))]
    expect(laneVersions(lanes)!.agentName).toBe('Agent')
    expect(renderToStaticMarkup(<LanePromptDiff lanes={lanes} />)).toContain('Versions of Agent')
  })

  it('reads the agent, both sides and their diff from a version compare', () => {
    const found = laneVersions(versionRun)!
    expect(found.agentName).toBe('Summariser')
    expect([found.left.label, found.right.label]).toEqual(['v1', 'v2, edited'])
    expect(found.diff.prompt.left.find((t) => t.type === 'left-only')?.text).toBe('three')
    expect(found.diff.prompt.right.find((t) => t.type === 'right-only')?.text).toBe('five')
    expect(found.diff.systemPrompt).not.toBeNull()
  })

  it('has no system prompt diff when neither side has one', () => {
    expect(laneVersions([lane(0, 'v1', version('a')), lane(1, 'v2', version('b'))])!.diff.systemPrompt).toBeNull()
  })

  it('reads the sides in lane order, whatever order they come in', () => {
    expect(laneVersions([versionRun[1], versionRun[0]])!.left.label).toBe('v1')
  })

  it('is null for anything else', () => {
    expect(laneVersions([lane(0, 'A'), lane(1, 'B')])).toBeNull()
    expect(laneVersions([versionRun[0], lane(1, 'B')])).toBeNull()
    expect(laneVersions([...versionRun, lane(2, 'v3', version('x'))])).toBeNull()
    expect(laneVersions([versionRun[0], lane(1, 'v2', version('b', { agentId: 'other' }))])).toBeNull()
    expect(laneVersions([versionRun[0]])).toBeNull()
  })
})

describe('LanePromptDiff', () => {
  it('names the agent and shows both prompts with the words that differ marked', () => {
    const html = renderToStaticMarkup(<LanePromptDiff lanes={versionRun} />)
    expect(html).toContain('Versions of Summariser')
    expect(html).toContain('Prompt diff')
    expect(html).toContain('System prompt')
    expect(html).toContain('v2, edited')
    expect(html).toMatch(/<(mark|span)[^>]*>three<\/(mark|span)>/)
  })

  it('renders nothing for a compare of models', () => {
    expect(renderToStaticMarkup(<LanePromptDiff lanes={[lane(0, 'A'), lane(1, 'B')]} />)).toBe('')
  })
})
