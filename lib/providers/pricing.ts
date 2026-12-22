/**
 * Pricing table for LLM models across all providers.
 * Prices are per million tokens in USD, last checked December 2026:
 * - Anthropic: https://platform.claude.com/docs/en/about-claude/pricing
 * - OpenAI: https://developers.openai.com/api/docs/pricing
 * - Google: https://ai.google.dev/gemini-api/docs/pricing
 *
 * Only list model ids that are still served (gpt-4o and gpt-4o-mini shut down
 * on 2027-01-14: https://developers.openai.com/api/docs/deprecations).
 * One model per hosted provider is marked `isDefault`: see default-model.ts. A model missing from this table
 * still runs (see `calculateCost` in each provider) but its cost shows as $0.
 */

import type { ModelConfig } from "./base";

/**
 * OpenAI model configurations and pricing.
 */
export const openaiModels: ModelConfig[] = [
  // These models only run at their default temperature (checked live, December 2026).
  // Prompts over 272k input tokens are billed at a higher rate, not modelled here
  {
    id: "gpt-6.2-sol",
    displayName: "GPT-6.2 Sol",
    provider: "openai",
    contextWindow: 1050000,
    inputPricePerMillion: 2.00,
    outputPricePerMillion: 10.00,
    fixedTemperature: true,
  },
  {
    id: "gpt-6.1-terra",
    displayName: "GPT-6.1 Terra",
    provider: "openai",
    contextWindow: 1050000,
    inputPricePerMillion: 1.00,
    outputPricePerMillion: 5.00,
    fixedTemperature: true,
  },
  {
    id: "gpt-6-luna",
    displayName: "GPT-6 Luna",
    provider: "openai",
    contextWindow: 1050000,
    inputPricePerMillion: 0.10,
    outputPricePerMillion: 0.50,
    fixedTemperature: true,
    isDefault: true,
  },
];

/**
 * Anthropic model configurations and pricing.
 */
export const anthropicModels: ModelConfig[] = [
  {
    id: "claude-opus-4-6",
    displayName: "Claude Opus 4.6",
    provider: "anthropic",
    contextWindow: 1000000,
    inputPricePerMillion: 5.00,
    outputPricePerMillion: 25.00,
  },
  {
    id: "claude-sonnet-4-6",
    displayName: "Claude Sonnet 4.6",
    provider: "anthropic",
    contextWindow: 1000000,
    inputPricePerMillion: 3.00,
    outputPricePerMillion: 15.00,
  },
  {
    id: "claude-haiku-4-5-20251001",
    displayName: "Claude Haiku 4.5",
    provider: "anthropic",
    contextWindow: 200000,
    inputPricePerMillion: 1.00,
    outputPricePerMillion: 5.00,
    isDefault: true,
  },
];

/**
 * Google model configurations and pricing.
 */
export const googleModels: ModelConfig[] = [
  {
    id: "gemini-2.5-pro",
    displayName: "Gemini 2.5 Pro",
    provider: "google",
    contextWindow: 1000000,
    // Prompts over 200k tokens are billed at a higher rate, not modelled here
    inputPricePerMillion: 1.25,
    outputPricePerMillion: 10.00,
  },
  {
    id: "gemini-2.5-flash",
    displayName: "Gemini 2.5 Flash",
    provider: "google",
    contextWindow: 1000000,
    inputPricePerMillion: 0.30,
    outputPricePerMillion: 2.50,
    isDefault: true,
  },
];

/**
 * Ollama model configurations (local models, no API costs).
 */
export const ollamaModels: ModelConfig[] = [
  {
    id: "llama3.2",
    displayName: "Llama 3.2",
    provider: "ollama",
    contextWindow: 128000,
    inputPricePerMillion: 0.00,
    outputPricePerMillion: 0.00,
  },
  {
    id: "mistral",
    displayName: "Mistral",
    provider: "ollama",
    contextWindow: 32000,
    inputPricePerMillion: 0.00,
    outputPricePerMillion: 0.00,
  },
  {
    id: "qwen2.5",
    displayName: "Qwen 2.5",
    provider: "ollama",
    contextWindow: 32000,
    inputPricePerMillion: 0.00,
    outputPricePerMillion: 0.00,
  },
];

/**
 * All model configurations across all providers.
 */
export const allModels: ModelConfig[] = [
  ...openaiModels,
  ...anthropicModels,
  ...googleModels,
  ...ollamaModels,
];

/**
 * Get model configuration by ID.
 * @param modelId The model ID to lookup
 * @returns The model configuration, or undefined if not found
 */
export function getModelConfig(modelId: string): ModelConfig | undefined {
  return allModels.find((model) => model.id === modelId);
}

/**
 * Get all models for a specific provider.
 * @param provider The provider name
 * @returns Array of model configurations for that provider
 */
export function getModelsByProvider(provider: string): ModelConfig[] {
  return allModels.filter((model) => model.provider === provider);
}
