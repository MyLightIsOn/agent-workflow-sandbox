'use client';
import { useEffect } from 'react';
import { getWorkflowPersistence } from '@/lib/store/persistence-instance';

/**
 * Starts autosave for the workflow on the canvas and restores the one that was
 * open last. Mounted in the root layout so it also runs on Templates and
 * History, which can put a workflow on the canvas. Renders nothing.
 */
export function WorkflowPersistence() {
  useEffect(() => {
    const persistence = getWorkflowPersistence();
    // The last chance to write before a tab is closed or put in the background
    const flush = () => { void persistence.flush(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  return null;
}
