'use client'

import React from 'react'
import { MarkdownOutput } from '@/components/markdown-output'
import { looksLikeMarkdown, splitLog } from '@/lib/console/log-parts'

function colourOf(log: string): string {
  if (log.startsWith('🤖')) return 'text-info';
  if (log.startsWith('📄')) return 'text-success';
  if (log.startsWith('💰')) return 'text-warning';
  if (log.startsWith('❌')) return 'text-destructive';
  if (log.startsWith('✅')) return 'text-success';
  if (log.startsWith('⚠️')) return 'text-warning';
  return 'text-foreground/80';
}

/**
 * One console line. With `markdown` on, model text that is written in markdown
 * is rendered; everything else, and all of it with `markdown` off, is shown
 * exactly as it was logged.
 */
export function formatLog(log: string, markdown = false) {
  const colour = colourOf(log);
  const parts = markdown ? splitLog(log) : null;

  if (!parts || !looksLikeMarkdown(parts.body)) {
    return <div className={colour}>{log}</div>;
  }

  return (
    <div className={colour}>
      <div>{parts.header}</div>
      <MarkdownOutput source={parts.body} variant="console" />
      {parts.footer && <div>{parts.footer}</div>}
    </div>
  );
}
