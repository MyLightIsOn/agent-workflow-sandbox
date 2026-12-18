'use client'

import React from 'react'

export function formatLog(log: string) {
  if (log.startsWith('🤖')) return <div className="text-info">{log}</div>;
  if (log.startsWith('📄')) return <div className="text-success">{log}</div>;
  if (log.startsWith('💰')) return <div className="text-warning">{log}</div>;
  if (log.startsWith('❌')) return <div className="text-destructive">{log}</div>;
  if (log.startsWith('✅')) return <div className="text-success">{log}</div>;
  if (log.startsWith('⚠️')) return <div className="text-warning">{log}</div>;
  return <div className="text-foreground/80">{log}</div>;
}
