import React from 'react';
import type { RunVersion } from '@/lib/prompt-versions/run-versions';

/** The prompt version each agent of a run used. "edited" means the run used changes that were not saved as a version */
export function RunPromptVersions({ versions }: { versions: RunVersion[] }) {
  if (versions.length === 0) return null;
  return (
    <div>
      <div className="eyebrow mb-2">Prompt versions</div>
      <div className="space-y-1">
        {versions.map((version) => (
          <div key={version.nodeId} className="flex items-center gap-2 text-sm">
            <span className="truncate font-medium text-foreground">{version.name}</span>
            <span className="text-muted-foreground">·</span>
            <span className="font-mono text-xs text-foreground/90">{version.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
