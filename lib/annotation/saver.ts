// lib/annotation/saver.ts
// Decides when the rating bar's changes are sent.

import type { Rating, RatingPatch } from '@/types/compare-run'

const NOTES_DELAY_MS = 500

export interface RatingSaver {
  /** Thumbs and stars are saved at once; notes 500 ms after the last change */
  change(patch: RatingPatch): void
  /** Saves what is waiting, now */
  flush(): void
}

export function createRatingSaver(
  save: (patch: RatingPatch) => Promise<Rating>,
  onState: (state: { failed: boolean; saved?: Rating }) => void,
): RatingSaver {
  let unsaved: RatingPatch = {}
  let timer: ReturnType<typeof setTimeout> | undefined
  // One request at a time, so that an older value cannot arrive after a newer one
  let sending = false
  let sendNext = false

  const done = () => {
    sending = false
    if (sendNext) send()
  }

  function send(): void {
    clearTimeout(timer)
    if (sending) {
      sendNext = true
      return
    }
    sendNext = false
    const patch = unsaved
    if (Object.keys(patch).length === 0) return
    unsaved = {}
    sending = true
    save(patch).then(
      (saved) => {
        onState({ failed: false, saved })
        done()
      },
      () => {
        // Goes again with the next change. What changed since then wins
        unsaved = { ...patch, ...unsaved }
        onState({ failed: true })
        done()
      },
    )
  }

  return {
    change(patch) {
      unsaved = { ...unsaved, ...patch }
      if ('thumbs' in patch || 'rating' in patch) {
        send()
      } else {
        clearTimeout(timer)
        timer = setTimeout(send, NOTES_DELAY_MS)
      }
    },
    flush: send,
  }
}
