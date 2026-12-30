/** Rule mode of the Score node: checks that need no model */

import type { ScoreRule } from '@/types/score'

/** What is wrong with a rule's settings, or null */
export function ruleProblem(rule: ScoreRule): string | null {
  // A workflow file written by hand may hold anything here
  const type: unknown = (rule as { type?: unknown } | null)?.type;
  if (type !== 'contains' && type !== 'regex' && type !== 'json' && type !== 'length') return 'Unknown rule'
  if (rule.type === 'contains') return rule.text ? null : 'No text to look for'
  if (rule.type === 'regex') {
    if (!rule.pattern) return 'No pattern'
    try {
      new RegExp(rule.pattern, rule.flags)
      return null
    } catch (error) {
      return `Invalid regex: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  if (rule.type === 'length') {
    if (rule.min === undefined && rule.max === undefined) return 'No minimum or maximum'
    if (rule.min !== undefined && rule.max !== undefined && rule.min > rule.max) return 'The minimum is above the maximum'
  }
  return null
}

/** Why the input fails one rule, or null when it passes */
function failure(input: string, rule: ScoreRule): string | null {
  switch (rule.type) {
    case 'contains': {
      const found = rule.caseSensitive
        ? input.includes(rule.text)
        : input.toLowerCase().includes(rule.text.toLowerCase())
      return found ? null : `Does not contain "${rule.text}"`
    }
    case 'regex':
      // A new RegExp each time: one with the g flag remembers where it stopped
      return new RegExp(rule.pattern, rule.flags).test(input) ? null : `Does not match /${rule.pattern}/${rule.flags ?? ''}`
    case 'json':
      try {
        JSON.parse(input.trim())
        return null
      } catch {
        return 'Not valid JSON'
      }
    case 'length': {
      // By code point, so an emoji is one character
      const length = [...input].length
      if (rule.min !== undefined && length < rule.min) return `Shorter than ${rule.min} characters`
      if (rule.max !== undefined && length > rule.max) return `Longer than ${rule.max} characters`
      return null
    }
  }
}

/**
 * The input passes when every rule does; the reason names each rule it failed.
 * Assumes every rule is valid (`ruleProblem`) and that there is at least one
 */
export function evaluateRules(input: string, rules: ScoreRule[]): { passed: boolean; reason: string } {
  const failures = rules.map((rule) => failure(input, rule)).filter((f) => f !== null)
  if (failures.length > 0) return { passed: false, reason: failures.join('; ') }
  return { passed: true, reason: rules.length === 1 ? 'The rule passed' : `All ${rules.length} rules passed` }
}
