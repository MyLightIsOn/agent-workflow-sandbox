'use client';
import React, { useRef, useEffect, useState } from "react";
import { formatLog } from './format-log';
import { useWorkflowStore } from '@/lib/store/workflow-store';

function Console() {
  const logs = useWorkflowStore(s => s.logs);
  const markdown = useWorkflowStore(s => s.consoleMarkdown);
  const consoleRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    if (autoScroll && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const isAtBottom = Math.abs(target.scrollHeight - target.scrollTop - target.clientHeight) < 1;
    setAutoScroll(isAtBottom);
  };

  return (
    <div
      ref={consoleRef}
      onScroll={handleScroll}
      className="h-full overflow-auto px-4 py-3 font-mono text-xs"
    >
      {logs.length === 0 ? (
        <div className="text-muted-foreground/70">
          <span className="text-primary">›</span> No output yet. Click Run to start.
        </div>
      ) : (
        <div className="whitespace-pre-wrap leading-relaxed space-y-1">
          {logs.map((log, index) => (
            <div key={index}>{formatLog(log, markdown)}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export default Console;
