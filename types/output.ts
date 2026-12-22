export type OutputData = {
  name?: string;
  preview?: string;
  /** The last run reached this node but nothing was passed to it (an upstream node failed and was skipped) */
  empty?: boolean;
  executionState?: 'idle' | 'executing' | 'completed' | 'error';
  executionError?: string;
};
