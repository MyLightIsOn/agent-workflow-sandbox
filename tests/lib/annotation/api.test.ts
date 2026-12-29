import { describe, it, expect, afterEach, vi } from 'vitest'
import { saveRating } from '@/lib/annotation/api'

afterEach(() => { vi.unstubAllGlobals() })

describe('saveRating', () => {
  it('sends a request that outlives the page', async () => {
    const fetchMock = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)

    await saveRating('run-1', -1, { notes: 'last words' })

    expect(fetchMock).toHaveBeenCalledWith('/api/runs/run-1/ratings', expect.objectContaining({
      method: 'PUT',
      keepalive: true,
      body: JSON.stringify({ notes: 'last words', lane: -1 }),
    }))
  })
})
