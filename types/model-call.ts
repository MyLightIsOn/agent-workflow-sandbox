import type { Message } from '@/lib/providers/base';

/**
 * One model call made (or, in mock mode, that would have been made) during a
 * run: exactly what the model was given. Kept for the current run only.
 */
export interface ModelCall {
  id: string;
  nodeId: string;
  nodeName: string;
  /** What made the call: an agent, or the LLM judge of a router, a loop or a Score node */
  kind: 'agent' | 'router-judge' | 'loop-judge' | 'score-judge';
  /** "provider/model-id" */
  model: string;
  /** A mock call was assembled but not sent */
  mode: 'mock' | 'live';
  /** Undefined when the node leaves it to the provider's default */
  temperature?: number;
  maxTokens?: number;
  messages: Message[];
  /** What the call was for, when a node makes several: a route's label, a loop pass */
  label?: string;
}
