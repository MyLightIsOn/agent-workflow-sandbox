import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRatingSaver } from '@/lib/annotation/saver'
import type { Rating, RatingPatch } from '@/types/compare-run'

const saved: Rating = {
  id: 'r-1', runId: 'run-1', lane: -1, thumbs: null, rating: 3, notes: '',
  createdAt: '2026-04-02T10:00:00.000Z', updatedAt: '2026-04-02T10:00:00.000Z',
}

const save = vi.fn<(patch: RatingPatch) => Promise<Rating>>()
const onState = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  save.mockReset().mockResolvedValue(saved)
  onState.mockReset()
})
afterEach(() => { vi.useRealTimers() })

const settle = () => vi.advanceTimersByTimeAsync(0)

describe('createRatingSaver', () => {
  it('a star saves at once', async () => {
    createRatingSaver(save, onState).change({ rating: 3 })
    expect(save).toHaveBeenCalledWith({ rating: 3 })
    await settle()
    expect(onState).toHaveBeenLastCalledWith({ failed: false, saved })
  })

  it('notes save once, 500 ms after typing stops', async () => {
    const saver = createRatingSaver(save, onState)
    saver.change({ notes: 'a' })
    await vi.advanceTimersByTimeAsync(400)
    saver.change({ notes: 'ab' })
    await vi.advanceTimersByTimeAsync(400)
    saver.change({ notes: 'abc' })
    await vi.advanceTimersByTimeAsync(499)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save.mock.calls).toEqual([[{ notes: 'abc' }]])
  })

  it('flush saves pending notes and does nothing when none are pending', async () => {
    const saver = createRatingSaver(save, onState)
    saver.flush()
    expect(save).not.toHaveBeenCalled()
    saver.change({ notes: 'typed' })
    saver.flush()
    expect(save.mock.calls).toEqual([[{ notes: 'typed' }]])
    saver.flush()
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('a failed save reports failed: true, and the next change sends the unsaved values too', async () => {
    save.mockRejectedValueOnce(new Error('HTTP 500'))
    const saver = createRatingSaver(save, onState)
    saver.change({ rating: 3 })
    await settle()
    expect(onState).toHaveBeenLastCalledWith({ failed: true })
    expect(save).toHaveBeenCalledTimes(1)

    saver.change({ thumbs: true })
    expect(save).toHaveBeenLastCalledWith({ rating: 3, thumbs: true })
    await settle()
    expect(onState).toHaveBeenLastCalledWith({ failed: false, saved })
  })

  it('sends one request at a time, so an older value cannot arrive last', async () => {
    let fail!: (e: Error) => void
    save.mockImplementationOnce(() => new Promise<Rating>((_, reject) => { fail = reject }))
    const saver = createRatingSaver(save, onState)
    saver.change({ rating: 2 })
    saver.change({ thumbs: false })
    saver.change({ rating: 5 })
    expect(save).toHaveBeenCalledTimes(1)

    fail(new Error('HTTP 500'))
    await settle()
    expect(save.mock.calls[1]).toEqual([{ rating: 5, thumbs: false }])
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('keeps notes typed during a request waiting for their 500 ms', async () => {
    const saver = createRatingSaver(save, onState)
    saver.change({ rating: 2 })
    saver.change({ notes: 'n' })
    await settle()
    expect(save).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(save.mock.calls[1]).toEqual([{ notes: 'n' }])
  })
})
