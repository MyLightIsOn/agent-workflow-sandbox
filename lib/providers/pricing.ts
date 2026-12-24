/**
 * Pricing table for LLM models across all providers.
 * Prices are per million tokens in USD, last checked December 24, 2026:
 * - Anthropic: https://platform.claude.com/docs/en/about-claude/pricing
 * - OpenAI: https://developers.openai.com/api/docs/pricing
 * - Google: https://aistudio.google.com/docs/pricing
 *
 * Only list model ids that are still served (gpt-4o and gpt-4o-mini shut down
 * on 2027-01-14: https://developers.openai.com/api/docs/deprecations). Google shut
 * down gemini-2.5-pro and gemini-2.5-flash on 2026-12-01 and answers those ids with
 * newer models (https://aistudio.google.com/docs/deprecations).
 * One model per hosted provider is marked `isDefault`: see default-model.ts. A model missing from this table
 * still runs (see `calculateCost` in each provider) but its cost shows as $0.
 */

import type { ModelConfig } from "./base";

/**
 * OpenAI model configurations and pricing.
 */
export const openaiModels: ModelConfig[] = [
  // These models only run at their default temperature (Sol, Terra and Luna checked
  // live, December 2026; Astra from OpenAI's migration guides).
  // Prompts over 272k input tokens are billed at a higher rate, not modelled here
  {
    id: "gpt-6.3-astra",
    displayName: "GPT-6.3 Astra",
    provider: "openai",
    contextWindow: 1050000,
    inputPricePerMillion: 8.00,
    outputPricePerMillion: 40.00,
    fixedTemperature: true,
  },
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
  // Claude 4.7 and later reject a non-default temperature:
  // https://platform.claude.com/docs/en/about-claude/model-deprecations
  {
    id: "claude-fable-5-2",
    displayName: "Claude Fable 5.2",
    provider: "anthropic",
    contextWindow: 1000000,
    inputPricePerMillion: 8.00,
    outputPricePerMillion: 40.00,
    fixedTemperature: true,
  },
  {
    id: "claude-opus-5-6",
    displayName: "Claude Opus 5.6",
    provider: "anthropic",
    contextWindow: 1000000,
    inputPricePerMillion: 4.00,
    outputPricePerMillion: 20.00,
    fixedTemperature: true,
  },
  {
    id: "claude-sonnet-5-6",
    displayName: "Claude Sonnet 5.6",
    provider: "anthropic",
    contextWindow: 1000000,
    inputPricePerMillion: 2.00,
    outputPricePerMillion: 10.00,
    fixedTemperature: true,
  },
  {
    id: "claude-haiku-5-5",
    displayName: "Claude Haiku 5.5",
    provider: "anthropic",
    contextWindow: 1000000,
    // Prompts over 100k tokens are billed at a higher rate, not modelled here
    inputPricePerMillion: 0.10,
    outputPricePerMillion: 0.50,
    fixedTemperature: true,
    isDefault: true,
  },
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
  },
];

/**
 * Google model configurations and pricing.
 */
export const googleModels: ModelConfig[] = [
  {
    id: "gemini-4-carbon",
    displayName: "Gemini Carbon",
    provider: "google",
    contextWindow: 1048576,
    inputPricePerMillion: 4.00,
    outputPricePerMillion: 20.00,
  },
  {
    id: "gemini-4-neon",
    displayName: "Gemini Neon",
    provider: "google",
    contextWindow: 1048576,
    inputPricePerMillion: 3.00,
    outputPricePerMillion: 15.00,
  },
  {
    id: "gemini-helium",
    displayName: "Gemini Helium",
    provider: "google",
    contextWindow: 1048576,
    inputPricePerMillion: 1.50,
    outputPricePerMillion: 7.50,
  },
  {
    id: "gemini-3.5-flash-lite",
    displayName: "Gemini 3.5 Flash-Lite",
    provider: "google",
    contextWindow: 1048576,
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
