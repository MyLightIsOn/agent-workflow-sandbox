'use client'
import React from 'react'
import { Input } from '@/components/ui/input'

/** Anything but a whole number above zero means no limit */
export function parseMaxTokens(typed: string): number | undefined {
  const limit = parseInt(typed, 10)
  return limit > 0 ? limit : undefined
}

/** Empty until the user sets a limit: none is sent, so none is shown */
export function MaxTokensField({ value, onChange }: {
  value: number | undefined
  onChange: (value: number | undefined) => void
}) {
  return (
    <div className="grid gap-1.5">
      <label className="text-xs text-muted-foreground" htmlFor="max-tokens">Max Tokens</label>
      <Input
        id="max-tokens"
        type="number"
        min="1"
        max="100000"
        placeholder="Not set"
        value={value ?? ''}
        onChange={(e) => onChange(parseMaxTokens(e.target.value))}
      />
      <div className="text-[10px] text-muted-foreground">
        Not set: the provider&apos;s own limit applies (4096 for Anthropic)
      </div>
    </div>
  )
}
