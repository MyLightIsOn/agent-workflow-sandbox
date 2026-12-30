/** One saved wording of an agent's prompt and system prompt */
export interface PromptVersion {
  /** Random and never shown: two versions may share a number after an undo */
  id: string;
  /** 1, 2, 3 … */
  number: number;
  prompt: string;
  systemPrompt?: string;
  /** ms */
  savedAt: number;
  note?: string;
}

export type AgentData = {
  prompt: string;
  /** Optional. Sent as the system message, ahead of memory, context and the prompt */
  systemPrompt?: string;
  name?: string;
  model?: string; // Format: "provider/model-id" e.g. "openai/gpt-6-luna"
  preview?: string;
  mode?: 'mock' | 'live'; // Default to 'mock'
  /**
   * Replies to use in mock mode, one per call in a run (the last one repeats).
   * Without any, the mock reply is a stock sentence that says no model was called.
   */
  mockResponses?: string[];
  streaming?: boolean; // Default to false
  temperature?: number;
  maxTokens?: number;
  executionState?: 'idle' | 'executing' | 'completed' | 'error';
  executionError?: string;
  /** Saved versions of the prompt and system prompt, oldest first */
  promptVersions?: PromptVersion[];
  /** Number of the version the fields were last saved as or restored from */
  promptVersion?: number;
  memoryRead?: string[];
  memoryWrite?: string;
};
