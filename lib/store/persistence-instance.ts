import { openWorkflowDb } from '@/lib/storage/workflow-db';
import { startWorkflowPersistence, type WorkflowPersistence } from './workflow-persistence';

let instance: WorkflowPersistence | null = null;

/**
 * The page's one autosave instance, started on first use. One for the life of
 * the page, so an effect that runs twice (React strict mode) does not start two.
 */
export function getWorkflowPersistence(): WorkflowPersistence {
  if (typeof window === 'undefined') {
    throw new Error('Workflow persistence is only available in the browser');
  }
  instance ??= startWorkflowPersistence(openWorkflowDb());
  return instance;
}
