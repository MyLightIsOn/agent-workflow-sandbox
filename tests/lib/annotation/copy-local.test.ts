import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { copyLocalRatings, COPIED_KEY } from '@/lib/annotation/copy-local'
import type { Annotation } from '@/types'

const OLD_KEY = 'agent-workflow-sandbox:annotations'

const annotation = (over: Partial<Annotation> = {}): Annotation => ({
  id: 'a-1',
  runId: 'run-1',
  provider: null,
  thumbs: true,
  rating: 4,
  notes: 'good',
  createdAt: '2026-04-02T10:00:00.000Z',
  updatedAt: '2026-04-02T10:01:00.000Z',
  ...over,
})

const store: Record<string, string> = {}
const fetchMock = vi.fn()
const info = vi.spyOn(console, 'info')

const stored = (annotations: unknown) => { store[OLD_KEY] = JSON.stringify(annotations) }
const posted = () => JSON.parse(fetchMock.mock.calls[0][1].body as string)

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value },
    removeItem: (key: string) => { delete store[key] },
  })
  fetchMock.mockReset().mockImplementation(async () => new Response('{"imported":1,"skipped":0}'))
  vi.stubGlobal('fetch', fetchMock)
  info.mockReset().mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('copyLocalRatings', () => {
  it('copies whole-run ratings once and sets the flag', async () => {
    stored([annotation(), annotation({ id: 'a-2', provider: 'openai/gpt-6-luna' })])
    const before = store[OLD_KEY]

    await copyLocalRatings()
    await copyLocalRatings()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/ratings/import')
    expect(fetchMock.mock.calls[0][1].method).toBe('POST')
    expect(posted()).toEqual({
      ratings: [{
        id: 'a-1', runId: 'run-1', lane: -1, thumbs: true, rating: 4, notes: 'good',
        createdAt: '2026-04-02T10:00:00.000Z', updatedAt: '2026-04-02T10:01:00.000Z',
      }],
    })
    expect(store[COPIED_KEY]).toBeTruthy()
    expect(store[OLD_KEY]).toBe(before)
  })

  it('logs what was copied', async () => {
    fetchMock.mockImplementationOnce(async () => new Response('{"imported":2,"skipped":1}'))
    stored([
      annotation(), annotation({ id: 'a-2' }), annotation({ id: 'a-3' }),
      annotation({ id: 'a-4', provider: 'openai/gpt-6-luna' }),
    ])
    await copyLocalRatings()
    expect(info.mock.calls).toEqual([['[ratings] copied from this browser: 4 found, 3 sent, 2 saved, 1 skipped']])
  })

  it('does not set the flag when the request fails, and tries again next time', async () => {
    stored([annotation()])
    fetchMock.mockImplementationOnce(async () => new Response('{}', { status: 500 }))

    await expect(copyLocalRatings()).rejects.toThrow('500')
    expect(store[COPIED_KEY]).toBeUndefined()
    expect(info).not.toHaveBeenCalled()

    await copyLocalRatings()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(store[COPIED_KEY]).toBeTruthy()
  })

  it('does nothing once the flag is set', async () => {
    stored([annotation()])
    store[COPIED_KEY] = '1'
    await copyLocalRatings()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sets the flag without a request when there is nothing to copy', async () => {
    await copyLocalRatings()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(info).not.toHaveBeenCalled()
    expect(store[COPIED_KEY]).toBeTruthy()
  })

  it('leaves out stored ratings the server would refuse, and copies the rest', async () => {
    stored([
      null,
      annotation({ id: 'bad-stars', rating: 9 }),
      { ...annotation(), id: undefined },
      annotation({ id: 'long', notes: 'x'.repeat(10001) }),
      annotation({ id: 'ok' }),
    ])
    await copyLocalRatings()
    expect(posted().ratings.map((r: { id: string }) => r.id)).toEqual(['ok'])
  })

  it('does nothing in the demo', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO', '1')
    stored([annotation()])
    await copyLocalRatings()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(store[COPIED_KEY]).toBeUndefined()
  })
})
