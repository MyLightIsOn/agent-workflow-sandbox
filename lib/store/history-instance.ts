import { startWorkflowHistory, type WorkflowHistory } from './workflow-history';

let instance: WorkflowHistory | null = null;

/**
 * The page's one undo history, started on first use. One for the life of the
 * page, so it survives a visit to History or Templates and an effect that runs
 * twice (React strict mode) does not start two.
 */
export function getWorkflowHistory(): WorkflowHistory {
  if (typeof window === 'undefined') {
    throw new Error('Workflow history is only available in the browser');
  }
  instance ??= startWorkflowHistory();
  return instance;
}
