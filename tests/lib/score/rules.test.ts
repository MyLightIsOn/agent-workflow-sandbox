import { describe, expect, it } from 'vitest'
import { evaluateRules, ruleProblem } from '@/lib/score/rules'
import type { ScoreRule } from '@/types/score'

const r = (rule: object, i = 0) => ({ id: `r${i}`, ...rule }) as ScoreRule

describe('evaluateRules', () => {
  it('contains ignores case unless told otherwise', () => {
    expect(evaluateRules('A Refund is due', [r({ type: 'contains', text: 'refund' })]).passed).toBe(true)
    expect(evaluateRules('A Refund is due', [r({ type: 'contains', text: 'refund', caseSensitive: true })]))
      .toEqual({ passed: false, reason: 'Does not contain "refund"' })
  })

  it('regex uses the flags', () => {
    expect(evaluateRules('Order #123', [r({ type: 'regex', pattern: '^order #\\d+$', flags: 'i' })]).passed).toBe(true)
    expect(evaluateRules('nope', [r({ type: 'regex', pattern: '\\d+' })]).reason).toBe('Does not match /\\d+/')
  })

  it('a g flag does not make a rule pass only every other time', () => {
    const rules = [r({ type: 'regex', pattern: 'a', flags: 'g' })]
    expect(evaluateRules('a', rules).passed).toBe(true)
    expect(evaluateRules('a', rules).passed).toBe(true)
  })

  it('valid JSON is the whole text, trimmed', () => {
    expect(evaluateRules(' {"a":1}\n', [r({ type: 'json' })]).passed).toBe(true)
    expect(evaluateRules('Here: {"a":1}', [r({ type: 'json' })]).reason).toBe('Not valid JSON')
    expect(evaluateRules('', [r({ type: 'json' })]).passed).toBe(false)
  })

  it('length counts characters, not UTF-16 units', () => {
    expect(evaluateRules('👍👍', [r({ type: 'length', max: 2 })]).passed).toBe(true)
    expect(evaluateRules('abc', [r({ type: 'length', min: 5 })]).reason).toBe('Shorter than 5 characters')
    expect(evaluateRules('abcdef', [r({ type: 'length', max: 5 })]).reason).toBe('Longer than 5 characters')
  })

  it('passes only when every rule passes, and names each failure', () => {
    const rules = [r({ type: 'contains', text: 'refund' }, 0), r({ type: 'length', max: 3 }, 1), r({ type: 'json' }, 2)]
    expect(evaluateRules('hello', rules)).toEqual({
      passed: false,
      reason: 'Does not contain "refund"; Longer than 3 characters; Not valid JSON',
    })
    expect(evaluateRules('{"refund":1}', [rules[0], rules[2]])).toEqual({ passed: true, reason: 'All 2 rules passed' })
    expect(evaluateRules('refund', [rules[0]]).reason).toBe('The rule passed')
  })
})

describe('ruleProblem', () => {
  it('names what is wrong with a rule', () => {
    expect(ruleProblem(r({ type: 'regex', pattern: '(' }))).toMatch(/^Invalid regex/)
    expect(ruleProblem(r({ type: 'regex', pattern: 'a', flags: 'zz' }))).toMatch(/^Invalid regex/)
    expect(ruleProblem(r({ type: 'contains', text: '' }))).toBe('No text to look for')
    expect(ruleProblem(r({ type: 'length' }))).toBe('No minimum or maximum')
    expect(ruleProblem(r({ type: 'length', min: 9, max: 3 }))).toBe('The minimum is above the maximum')
    expect(ruleProblem(r({ type: 'json' }))).toBeNull()
  })

  it('does not know a rule of another type, or what is not a rule', () => {
    expect(ruleProblem(r({ type: 'sentiment' }))).toBe('Unknown rule')
    expect(ruleProblem(r({}))).toBe('Unknown rule')
    expect(ruleProblem(null as unknown as ScoreRule)).toBe('Unknown rule')
  })

  it('takes a rule that is set up', () => {
    expect(ruleProblem(r({ type: 'regex', pattern: '\\d+', flags: 'i' }))).toBeNull()
    expect(ruleProblem(r({ type: 'contains', text: 'x' }))).toBeNull()
    expect(ruleProblem(r({ type: 'length', min: 0 }))).toBeNull()
  })
})
