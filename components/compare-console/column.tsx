'use client'

import React, { useRef, useState, useEffect } from 'react'
import { formatLog } from '@/components/console/format-log'
import { useWorkflowStore } from '@/lib/store/workflow-store'

export interface ConsoleColumnProps {
  provider: string   // e.g. "anthropic/claude-sonnet-4-6"
  displayName: string
  logs: string[]
  isLocked?: boolean
  /** Shown after the name: the agent, when the column is a version of its prompt */
  detail?: string
}

export function ConsoleColumn({ displayName, logs, isLocked, detail }: ConsoleColumnProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [autoScroll, setAutoScroll] = useState(true)
  const markdown = useWorkflowStore(s => s.consoleMarkdown)

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [logs, autoScroll])

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const t = e.currentTarget
    const atBottom = Math.abs(t.scrollHeight - t.scrollTop - t.clientHeight) < 4
    setAutoScroll(atBottom)
  }

  return (
    <div className="flex flex-col flex-1 min-w-64 border-r border-border last:border-r-0">
      {/* Column header */}
      <div className="flex items-center gap-2 px-4 py-1.5 border-b border-border text-xs text-foreground font-medium shrink-0">
        {isLocked && (
          <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-primary">
            Local
          </span>
        )}
        <span className="truncate">{displayName}</span>
        {detail && <span className="truncate font-normal text-muted-foreground">{detail}</span>}
      </div>

      {/* Log output */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-3 font-mono text-xs"
      >
        {logs.length === 0 ? (
          <span className="text-muted-foreground/70">Waiting for output…</span>
        ) : (
          <div className="whitespace-pre-wrap leading-relaxed space-y-1">
            {logs.map((log, i) => (
              <div key={i}>{formatLog(log, markdown)}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
