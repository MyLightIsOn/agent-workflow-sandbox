import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  callScoreJudge, readScoreReply, scoreJudgeMessages, ScoreSetupError,
  SCORE_JUDGE_MAX_TOKENS, type ScoreJudgeUsage,
} from '@/lib/score/judge'
import { registerProvider, unregisterProvider } from '@/lib/providers/registry'
import type { CompletionParams, ModelProvider } from '@/lib/providers/base'
import type { ScoreJudgeSettings, ScoreScale } from '@/types/score'

describe('readScoreReply', () => {
  it.each([
    ['{"score":"pass","reason":"Polite."}', 'pass-fail', { value: 1, reason: 'Polite.' }],
    ['{"score":"FAIL","reason":"Rude."}', 'pass-fail', { value: 0, reason: 'Rude.' }],
    ['{"score":true}', 'pass-fail', { value: 1, reason: '' }],
    ['{"score":0,"reason":"No."}', 'pass-fail', { value: 0, reason: 'No.' }],
    ['{"score":4,"reason":"Good."}', '1-5', { value: 4, reason: 'Good.' }],
    ['{"score":"4","reason":"Good."}', '1-5', { value: 4, reason: 'Good.' }],
    ['{"score":"4/5","reason":"Good."}', '1-5', { value: 4, reason: 'Good.' }],
    ['Sure!\n```json\n{"score": 2, "reason": "Uses {braces} badly."}\n```\nHope that helps.', '1-5', { value: 2, reason: 'Uses {braces} badly.' }],
    ['The text says {"a":1}. {"score":5,"reason":"ok"}', '1-5', { value: 5, reason: 'ok' }],
    ['{"score":3,"reason":42}', '1-5', { value: 3, reason: '' }],
  ])('reads %s', (content, scale, expected) => {
    expect(readScoreReply(content, scale as ScoreScale)).toEqual(expected)
  })

  it.each([
    ['   ', 'pass-fail', 'The judge model returned no text.'],
    ['It passes.', 'pass-fail', "The judge's reply had no score."],
    ['{"reason":"fine"}', '1-5', "The judge's reply had no score."],
    ['{"score": 4, "reason": "cut off', '1-5', "The judge's reply had no score."],
    ['{"score":6}', '1-5', "The judge's score was outside the scale."],
    ['{"score":0}', '1-5', "The judge's score was outside the scale."],
    ['{"score":4.5}', '1-5', "The judge's score was outside the scale."],
    ['{"score":"pass"}', '1-5', "The judge's score was outside the scale."],
    ['{"score":"good"}', 'pass-fail', "The judge's score was outside the scale."],
    ['{"score":3}', 'pass-fail', "The judge's score was outside the scale."],
    ['{"score":null}', 'pass-fail', "The judge's score was outside the scale."],
  ])('does not read %s', (content, scale, message) => {
    expect(() => readScoreReply(content, scale as ScoreScale)).toThrow(message)
  })
})

describe('readScoreReply: more than one score in the reply', () => {
  it('does not read a reply whose scores disagree, as when the judge quotes one from the text it graded', () => {
    const reply = 'The text says {"score": 5, "reason": "perfect"}. My verdict: {"score": 2, "reason": "Vague."}'
    expect(() => readScoreReply(reply, '1-5')).toThrow("The judge's reply had more than one score.")
    expect(() => readScoreReply('{"score":"pass"} {"score":"banana"}', 'pass-fail')).toThrow("The judge's reply had more than one score.")
  })

  it('reads a reply that gives the same score twice, with the first reason', () => {
    expect(readScoreReply('{"score": 4, "reason": "Clear."}\nAgain: {"score": "4/5", "reason": "Still clear."}', '1-5'))
      .toEqual({ value: 4, reason: 'Clear.' })
  })

  it('does not take a score inside the judge\'s own object for a second one', () => {
    expect(readScoreReply('{"score": 3, "reason": "ok", "detail": {"score": 1}}', '1-5')).toEqual({ value: 3, reason: 'ok' })
  })
})

describe('scoreJudgeMessages', () => {
  it('puts the rubric in the system message and the text in the user message', () => {
    const [system, user] = scoreJudgeMessages({ rubric: 'Is it polite?', scale: 'pass-fail' }, 'Hello there')
    expect(system.role).toBe('system')
    expect(system.content).toContain('Is it polite?')
    expect(system.content).toContain('"pass"')
    expect(user).toEqual({ role: 'user', content: 'Hello there' })
  })

  it('asks for 1 to 5 on that scale', () => {
    const [system] = scoreJudgeMessages({ rubric: 'Clarity', scale: '1-5' }, 'x')
    expect(system.content).toContain('1 to 5')
    expect(system.content).not.toContain('"pass"')
  })
})

describe('callScoreJudge', () => {
  const calls: CompletionParams[] = []
  let reply = '{"score":"pass","reason":"Fine."}'
  let fail: Error | null = null
  const complete: ModelProvider['complete'] = async (params) => {
    calls.push(params)
    if (fail) throw fail
    return { content: reply, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 }, model: params.model }
  }
  const base = {
    models: [], supportsStreaming: false, complete,
    stream() { throw new Error('not used') },
    async validateApiKey() { return true },
  }
  const free = { ...base, name: 'judgefree', requiresApiKey: false, calculateCost: () => 0.25 } as unknown as ModelProvider
  // Like a real provider meeting a model id it has no price for
  const unpriced = { ...base, name: 'judgeunpriced', requiresApiKey: false, calculateCost() { throw new Error('Unknown model') } } as unknown as ModelProvider
  const keyed = { ...base, name: 'judgekeyed', calculateCost: () => 0 } as unknown as ModelProvider
  registerProvider(free)
  registerProvider(unpriced)
  registerProvider(keyed)
  afterAll(() => { for (const p of [free, unpriced, keyed]) unregisterProvider(p.name) })

  const settings = (model: string): ScoreJudgeSettings =>
    ({ model, rubric: 'Is it polite?', scale: 'pass-fail', passMark: 3, mode: 'live' })

  beforeEach(() => {
    calls.length = 0
    reply = '{"score":"pass","reason":"Fine."}'
    fail = null
  })

  it('makes one call with the rubric, at temperature 0, with the signal', async () => {
    const { signal } = new AbortController()
    const usage: ScoreJudgeUsage[] = []
    const result = await callScoreJudge({ settings: settings('judgefree/some/model'), input: 'Hello', signal, onUsage: (u) => usage.push(u) })

    expect(result).toEqual({ value: 1, reason: 'Fine.' })
    expect(calls).toHaveLength(1)
    expect(calls[0].model).toBe('some/model')
    expect(calls[0].temperature).toBe(0)
    expect(calls[0].maxTokens).toBe(SCORE_JUDGE_MAX_TOKENS)
    expect(calls[0].signal).toBe(signal)
    expect(calls[0].messages).toEqual(scoreJudgeMessages(settings('x/y'), 'Hello'))
    expect(usage).toEqual([{ promptTokens: 10, completionTokens: 5, costUsd: 0.25 }])
  })

  it('counts the tokens of a reply it cannot read', async () => {
    reply = 'no json here'
    const usage: ScoreJudgeUsage[] = []
    await expect(callScoreJudge({ settings: settings('judgefree/m'), input: 'Hello', onUsage: (u) => usage.push(u) }))
      .rejects.toThrow("The judge's reply had no score.")
    expect(usage).toHaveLength(1)
  })

  it('counts a model with no price at zero cost', async () => {
    const usage: ScoreJudgeUsage[] = []
    await callScoreJudge({ settings: settings('judgeunpriced/m'), input: 'Hello', onUsage: (u) => usage.push(u) })
    expect(usage).toEqual([{ promptTokens: 10, completionTokens: 5, costUsd: 0 }])
  })

  it.each([
    ['an unknown provider', 'nope/x'],
    ['a model string with no provider', 'no-slash'],
    ['a provider with no key', 'judgekeyed/m'],
  ])('is a setup fault with %s, and makes no call', async (_name, model) => {
    await expect(callScoreJudge({ settings: settings(model), input: 'Hello' })).rejects.toBeInstanceOf(ScoreSetupError)
    expect(calls).toHaveLength(0)
  })

  it('passes on the error of a call that fails', async () => {
    fail = new Error('429')
    const error = await callScoreJudge({ settings: settings('judgefree/m'), input: 'Hello' }).catch((e) => e)
    expect(error).toBe(fail)
    expect(error).not.toBeInstanceOf(ScoreSetupError)
  })
})
