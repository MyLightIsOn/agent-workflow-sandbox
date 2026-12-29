"use client"

import { ThumbsUp, ThumbsDown, MessageSquare } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { saveRating } from '@/lib/annotation/api'
import { createRatingSaver } from '@/lib/annotation/saver'
import { MAX_NOTES } from '@/lib/compare/validate'
import type { Rating, RatingPatch } from '@/types/compare-run'
import { DownloadRatingsButton } from './download-ratings-button'
import { StarRating } from './star-rating'

interface AnnotationBarProps {
  runId: string
  /** The lane of a compare run, or WHOLE_RUN */
  lane: number
  /** The rating as it was fetched. Read when the bar appears; after that the bar shows its own changes */
  initial: Rating | null
  /** Show the button that downloads every rating */
  showDownload?: boolean
  onSaved?: (rating: Rating) => void
}

export function AnnotationBar(props: AnnotationBarProps) {
  // Another run or lane is another bar, with nothing carried over
  return <Bar key={`${props.runId}:${props.lane}`} {...props} />
}

function Bar({ runId, lane, initial, showDownload = false, onSaved }: AnnotationBarProps) {
  const [annotation, setAnnotation] = useState<Required<RatingPatch>>(() => ({
    thumbs: initial?.thumbs ?? null,
    rating: initial?.rating ?? null,
    notes: initial?.notes ?? '',
  }))
  const [notesOpen, setNotesOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const onSavedRef = useRef(onSaved)
  const closing = useRef(false)
  const [saver] = useState(() =>
    createRatingSaver(
      (patch) =>
        saveRating(runId, lane, patch).catch((error) => {
          // With the bar gone there is nowhere to show it
          if (closing.current) console.error('Rating not saved', error)
          throw error
        }),
      (state) => {
        setFailed(state.failed)
        if (state.saved) onSavedRef.current?.(state.saved)
      },
    ),
  )

  useEffect(() => {
    onSavedRef.current = onSaved
  }, [onSaved])

  // Notes still waiting are saved when the bar goes away, or the page does
  useEffect(() => {
    closing.current = false
    const flush = () => saver.flush()
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      closing.current = true
      flush()
    }
  }, [saver])

  const update = (patch: RatingPatch) => {
    setAnnotation((current) => ({ ...current, ...patch }))
    saver.change(patch)
  }

  const handleThumbsUp = () => update({ thumbs: annotation.thumbs === true ? null : true })
  const handleThumbsDown = () => update({ thumbs: annotation.thumbs === false ? null : false })
  const handleRating = (value: number | null) => update({ rating: value })
  const handleNotes = (e: React.ChangeEvent<HTMLTextAreaElement>) => update({ notes: e.target.value })

  return (
    <div className="border rounded-lg bg-muted/40 px-3 py-2 flex flex-col gap-2">
      <div className="flex items-center gap-3">
        {/* Thumbs */}
        <button
          type="button"
          aria-label="Thumbs up"
          aria-pressed={annotation.thumbs === true}
          onClick={handleThumbsUp}
          className={`transition-colors focus:outline-none ${
            annotation.thumbs === true ? 'text-success' : 'text-muted-foreground hover:text-success'
          }`}
        >
          <ThumbsUp size={14} />
        </button>
        <button
          type="button"
          aria-label="Thumbs down"
          aria-pressed={annotation.thumbs === false}
          onClick={handleThumbsDown}
          className={`transition-colors focus:outline-none ${
            annotation.thumbs === false ? 'text-destructive' : 'text-muted-foreground hover:text-destructive'
          }`}
        >
          <ThumbsDown size={14} />
        </button>

        {/* Stars */}
        <StarRating value={annotation.rating} onChange={handleRating} />

        {/* Notes toggle */}
        <button
          type="button"
          aria-label="Toggle notes"
          onClick={() => setNotesOpen(o => !o)}
          className={`transition-colors focus:outline-none ml-1 ${
            annotation.notes ? 'text-info' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <MessageSquare size={14} />
        </button>

        {failed && <span role="status" className="text-xs text-destructive">Not saved</span>}

        {/* Download */}
        {showDownload && (
          <div className="ml-auto flex">
            <DownloadRatingsButton />
          </div>
        )}
      </div>

      {/* Notes textarea — visible when open or when existing notes are non-empty */}
      {(notesOpen || !!annotation.notes) && (
        <textarea
          value={annotation.notes}
          maxLength={MAX_NOTES}
          onChange={handleNotes}
          placeholder="Add notes…"
          rows={2}
          className="field h-auto py-1.5 text-xs resize-none"
        />
      )}
    </div>
  )
}
