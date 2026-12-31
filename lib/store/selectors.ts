import { useWorkflowStore } from './workflow-store';

export const useSelectedNode = () =>
  useWorkflowStore(s => s.nodes.find(n => n.id === s.selectedId));

/** A single, compare or batch run is going or paused */
export const runInFlight = (s: { executionStatus: string; batchActive: boolean }): boolean =>
  s.executionStatus !== 'idle' || s.batchActive;

export const useExecutionStatus = () =>
  useWorkflowStore(s => s.executionStatus);
