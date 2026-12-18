export interface MemoryData {
  name: string;
  scope: 'workflow' | 'global';
  /** 'write' (default) stores the node's input; 'read' outputs stored values. */
  mode?: 'write' | 'read';
  /** In read mode, the keys to output (empty = everything). In write mode, the keys last stored. */
  keys: string[];
  executionState?: 'idle' | 'executing' | 'completed' | 'error';
  executionError?: string;
}
