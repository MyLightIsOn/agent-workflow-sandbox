/**
 * Base interfaces for LLM provider integration.
 * Defines the contract that all provider implementations must follow.
 */

/**
 * Represents a single message in a conversation.
 */
export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Token usage statistics for a completion.
 */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/**
 * Configuration for a specific model.
 */
export interface ModelConfig {
  id: string;
  displayName: string;
  provider: string;
  contextWindow: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  /** The provider's default: the inexpensive model that templates and new agents start with */
  isDefault?: boolean;
  /** The model only runs at its default temperature and rejects any other value */
  fixedTemperature?: boolean;
}

/**
 * Parameters for requesting a completion from a model.
 */
export interface CompletionParams {
  model: string;
  messages: Message[];
  temperature?: number;
  maxTokens?: number;
  apiKey: string;
  /** Aborts the request (and any stream in flight) when the run is cancelled */
  signal?: AbortSignal;
}

/**
 * Response from a non-streaming completion request.
 */
export interface CompletionResponse {
  content: string;
  usage: TokenUsage;
  model: string;
}

/**
 * A single chunk from a streaming completion.
 */
export interface StreamChunk {
  delta: string;
  done: boolean;
  usage?: TokenUsage;
}

/**
 * Core interface that all LLM providers must implement.
 * Provides methods for completions, streaming, validation, and cost calculation.
 */
export interface ModelProvider {
  name: string;
  models: ModelConfig[];
  supportsStreaming: boolean;
  /** false for a provider that runs without a key (Ollama, an endpoint). Unset means true */
  requiresApiKey?: boolean;
  /** 'listed': a model has a price when it is in `models`. 'free': every model costs nothing.
   *  'unknown': no model has a known price. Unset means 'listed' */
  pricing?: 'listed' | 'free' | 'unknown';

  /**
   * Request a non-streaming completion from the provider.
   */
  complete(params: CompletionParams): Promise<CompletionResponse>;

  /**
   * Request a streaming completion from the provider.
   */
  stream(params: CompletionParams): AsyncIterator<StreamChunk>;

  /**
   * Validate that an API key is properly formatted and potentially valid.
   * Does not necessarily make a network request.
   */
  validateApiKey(apiKey: string): Promise<boolean>;

  /**
   * Calculate the cost in USD for the given token usage.
   * @param modelId - The model identifier to look up pricing
   * @param tokens - The token usage to calculate cost for
   */
  calculateCost(modelId: string, tokens: TokenUsage): number;
}
