"use client"

import { Download } from 'lucide-react'
import { fetchAllRatings } from '@/lib/annotation/api'
import { downloadAnnotations } from '@/lib/annotation/export'

/** Downloads every rating of every run, not only those on screen */
export function DownloadRatingsButton() {
  const handleDownload = () => {
    fetchAllRatings()
      .then((ratings) => downloadAnnotations(ratings, 'csv'))
      .catch(console.error)
  }

  return (
    <button
      type="button"
      aria-label="Download all ratings as CSV"
      title="Download all ratings (CSV)"
      onClick={handleDownload}
      className="text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
    >
      <Download size={14} />
    </button>
  )
}
