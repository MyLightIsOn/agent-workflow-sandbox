'use client';
import { useEffect } from 'react';
import { getWorkflowHistory } from '@/lib/store/history-instance';
import { undoShortcut } from '@/lib/store/undo-shortcut';

/**
 * Starts the undo history for the workflow on the canvas and listens for the
 * undo and redo shortcuts. Mounted by the editor. Renders nothing.
 */
export function WorkflowHistory() {
  useEffect(() => {
    const history = getWorkflowHistory();
    const onKeyDown = (event: KeyboardEvent) => {
      const modalOpen = document.querySelector('[aria-modal="true"]') !== null;
      const action = undoShortcut(event, { modalOpen });
      if (!action) return;
      // Ours even when there is nothing to undo, so the browser does not act on it instead
      event.preventDefault();
      if (action === 'undo') history.undo();
      else history.redo();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return null;
}
