/**
 * Route Evaluation Logic
 *
 * Evaluates router conditions and determines which route to take based on input content.
 */

import type { Route, RouterData, KeywordCondition, SentimentCondition, LLMJudgeCondition, JSONFieldCondition } from "@/types/router";
import { isKeywordCondition, isSentimentCondition, isLLMJudgeCondition, isJSONFieldCondition } from "@/types/router";
import { getProvider } from "@/lib/providers";
import { getApiKey } from "@/lib/storage/api-keys";
import { MALFORMED_MODEL_MESSAGE, parseModel } from "@/lib/providers/model-id";
import { needsApiKey, unknownProviderMessage } from "@/lib/providers/model-lookup";
import type { Message } from "@/lib/providers/base";
import { JUDGE_MAX_TOKENS, judgeReply } from "./judge";

/**
 * Result from LLM judge evaluation
 */
/** What the judge was given for one route (reported before the call is made) */
export interface LLMJudgeCall {
  model: string;
  messages: Message[];
  temperature: number;
  maxTokens: number;
  routeLabel: string;
}

export interface LLMJudgeResult {
  cost: number;
  tokens: number;
  promptTokens: number;
  completionTokens: number;
  decision: string;
}

/**
 * Evaluates all routes and returns the ID of the matching route.
 * Returns null if no route matches (caller should use default route if configured).
 *
 * @param input - The input text to evaluate
 * @param routerData - Router configuration with strategy and routes
 * @param onLLMJudgeResult - Optional callback for LLM judge results (cost, tokens, decision).
 *   Called once per judge call: a router asks the judge about each route until one matches
 * @param onLLMJudgeCall - Optional callback with what the judge is given, before each call
 * @returns Route ID that matched, or null if no match
 */
export async function evaluateRoutes(
  input: string,
  routerData: RouterData,
  onLLMJudgeResult?: (result: LLMJudgeResult) => void,
  onLLMJudgeCall?: (call: LLMJudgeCall) => void
): Promise<string | null> {
  if (!routerData.routes || routerData.routes.length === 0) {
    return null;
  }

  // Evaluate each route in order
  for (const route of routerData.routes) {
    const matches = await evaluateRoute(input, route, routerData, onLLMJudgeResult, onLLMJudgeCall);
    if (matches) {
      return route.id;
    }
  }

  return null;
}

/**
 * Evaluates a single route condition
 */
async function evaluateRoute(
  input: string,
  route: Route,
  routerData: RouterData,
  onLLMJudgeResult?: (result: LLMJudgeResult) => void,
  onLLMJudgeCall?: (call: LLMJudgeCall) => void
): Promise<boolean> {
  const { condition } = route;

  if (isKeywordCondition(condition)) {
    return evaluateKeywordCondition(input, condition);
  } else if (isSentimentCondition(condition)) {
    return await evaluateSentimentCondition(input, condition);
  } else if (isLLMJudgeCondition(condition)) {
    return await evaluateLLMJudgeCondition(input, route, routerData, onLLMJudgeResult, onLLMJudgeCall);
  } else if (isJSONFieldCondition(condition)) {
    return evaluateJSONFieldCondition(input, condition);
  }

  return false;
}

/**
 * Keyword Matching Evaluation
 *
 * Checks if input contains the specified keywords based on match mode.
 */
function evaluateKeywordCondition(
  input: string,
  condition: KeywordCondition
): boolean {
  if (!condition.keywords || condition.keywords.length === 0) {
    return false;
  }

  // Prepare input for matching
  const searchText = condition.caseSensitive ? input : input.toLowerCase();

  // Prepare keywords
  const keywords = condition.keywords.map(k =>
    condition.caseSensitive ? k : k.toLowerCase()
  );

  // Evaluate based on match mode
  if (condition.matchMode === 'any') {
    // Match if ANY keyword is found (OR logic)
    return keywords.some(keyword => searchText.includes(keyword));
  } else {
    // Match if ALL keywords are found (AND logic)
    return keywords.every(keyword => searchText.includes(keyword));
  }
}

/**
 * Sentiment Analysis Evaluation
 *
 * Uses a simple sentiment scoring algorithm to classify text sentiment.
 * For production use, consider integrating a proper sentiment analysis API.
 */
async function evaluateSentimentCondition(
  input: string,
  condition: SentimentCondition
): Promise<boolean> {
  const sentiment = analyzeSentiment(input);
  const threshold = condition.threshold || 0.5;

  // Check if detected sentiment matches target sentiment above threshold
  if (condition.targetSentiment === 'positive') {
    return sentiment.positive >= threshold;
  } else if (condition.targetSentiment === 'negative') {
    return sentiment.negative >= threshold;
  } else {
    return sentiment.neutral >= threshold;
  }
}

/**
 * Simple sentiment analysis using keyword-based scoring
 *
 * Returns scores for positive, negative, and neutral sentiment (0-1 range).
 * The highest score indicates the detected sentiment.
 *
 * NOTE: This is a basic implementation. For production use cases, consider:
 * - Using a proper NLP library (e.g., sentiment.js, compromise)
 * - Integrating with an API (e.g., OpenAI for LLM-based classification)
 * - Training a custom model for domain-specific sentiment
 */
function analyzeSentiment(text: string): {
  positive: number;
  negative: number;
  neutral: number;
} {
  const lowerText = text.toLowerCase();

  // Positive sentiment keywords
  const positiveWords = [
    'good', 'great', 'excellent', 'amazing', 'wonderful', 'fantastic', 'love',
    'happy', 'joy', 'excited', 'perfect', 'best', 'awesome', 'brilliant',
    'outstanding', 'superb', 'delighted', 'pleased', 'satisfied', 'positive',
    'nice', 'beautiful', 'impressive', 'remarkable'
  ];

  // Negative sentiment keywords
  const negativeWords = [
    'bad', 'terrible', 'awful', 'horrible', 'poor', 'worst', 'hate',
    'sad', 'angry', 'upset', 'disappointed', 'frustrated', 'annoyed',
    'negative', 'difficult', 'problem', 'issue', 'error', 'fail', 'wrong',
    'broken', 'useless', 'waste', 'disappointing'
  ];

  // Count keyword occurrences
  let positiveScore = 0;
  let negativeScore = 0;

  positiveWords.forEach(word => {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    const matches = lowerText.match(regex);
    if (matches) {
      positiveScore += matches.length;
    }
  });

  negativeWords.forEach(word => {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    const matches = lowerText.match(regex);
    if (matches) {
      negativeScore += matches.length;
    }
  });

  // Calculate scores (normalize to 0-1 range)
  const totalScore = positiveScore + negativeScore;

  if (totalScore === 0) {
    // No sentiment indicators found - classify as neutral
    return { positive: 0, negative: 0, neutral: 1.0 };
  }

  const positive = positiveScore / totalScore;
  const negative = negativeScore / totalScore;
  const neutral = 1.0 - (positive + negative);

  // Determine which sentiment is strongest
  const maxScore = Math.max(positive, negative, neutral);

  return {
    positive: positive === maxScore ? 1.0 : positive / maxScore,
    negative: negative === maxScore ? 1.0 : negative / maxScore,
    neutral: neutral === maxScore ? 1.0 : neutral / maxScore
  };
}

/**
 * Helper function to get human-readable sentiment label
 */
export function getSentimentLabel(text: string): 'positive' | 'negative' | 'neutral' {
  const scores = analyzeSentiment(text);

  if (scores.positive > scores.negative && scores.positive > scores.neutral) {
    return 'positive';
  } else if (scores.negative > scores.positive && scores.negative > scores.neutral) {
    return 'negative';
  } else {
    return 'neutral';
  }
}

/**
 * LLM Judge Evaluation
 *
 * Uses an LLM to classify input and determine if it should route to this path.
 * The LLM is asked to respond with the route label if it matches, or "none" if not.
 */
async function evaluateLLMJudgeCondition(
  input: string,
  route: Route,
  routerData: RouterData,
  onLLMJudgeResult?: (result: LLMJudgeResult) => void,
  onLLMJudgeCall?: (call: LLMJudgeCall) => void
): Promise<boolean> {
  const condition = route.condition as LLMJudgeCondition;

  // Get model (from condition override, router data, or default)
  const modelStr = condition.model || routerData.judgeModel;
  if (!modelStr) {
    throw new Error('LLM judge requires a model to be configured');
  }

  // Parse provider and model
  const parsed = parseModel(modelStr);
  if (!parsed) {
    throw new Error(MALFORMED_MODEL_MESSAGE);
  }

  const { provider: providerName, id: modelId } = parsed;
  const provider = getProvider(providerName);

  if (!provider) {
    throw new Error(unknownProviderMessage(providerName));
  }

  // Get API key
  const apiKey = getApiKey(providerName);
  if (!apiKey && needsApiKey(providerName)) {
    throw new Error(`No API key found for provider "${providerName}"`);
  }

  // Build prompt for the LLM judge
  const judgePrompt = condition.judgePrompt ||
    `Classify the following input and respond with "${route.label}" if it matches this route, or "none" if it doesn't.`;

  const messages: Message[] = [
    {
      role: 'system',
      content: `You are a routing classifier. Your job is to determine if the input should be routed to "${route.label}".

${judgePrompt}

Respond with ONLY the route label "${route.label}" if it matches, or "none" if it doesn't. Do not include any other text.`
    },
    {
      role: 'user',
      content: `Input to classify:\n\n${input}`
    }
  ];

  const temperature = 0.0; // Use deterministic output
  const maxTokens = JUDGE_MAX_TOKENS;
  onLLMJudgeCall?.({ model: modelStr, messages, temperature, maxTokens, routeLabel: route.label });

  let content: string;
  try {
    // Call LLM (non-streaming for simplicity)
    const response = await provider.complete({
      model: modelId,
      messages,
      temperature,
      maxTokens,
      apiKey
    });

    const cost = provider.calculateCost(modelId, response.usage);
    content = response.content;

    // Report result to callback
    if (onLLMJudgeResult) {
      onLLMJudgeResult({
        cost,
        tokens: response.usage.totalTokens,
        promptTokens: response.usage.inputTokens,
        completionTokens: response.usage.outputTokens,
        decision: content.trim()
      });
    }
  } catch (error) {
    // Re-throw with more context
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`LLM judge evaluation failed: ${errorMsg}`);
  }

  // Outside the try, so that an empty reply keeps its own message.
  // Otherwise the route matches when the reply contains its label
  return judgeReply(content).toLowerCase().includes(route.label.toLowerCase());
}

/**
 * JSON Field Evaluation
 *
 * Parses JSON from input and extracts a field value for comparison.
 * Supports nested field paths using dot notation (e.g., "user.name").
 */
function evaluateJSONFieldCondition(
  input: string,
  condition: JSONFieldCondition
): boolean {
  try {
    // Parse JSON from input
    const jsonData = JSON.parse(input);

    // Extract field value using dot notation
    const fieldValue = getNestedValue(jsonData, condition.field);

    if (fieldValue === undefined) {
      // Field not found in JSON
      return false;
    }

    // Apply operator
    return applyOperator(fieldValue, condition.operator, condition.value);
  } catch (error) {
    // JSON parsing failed - return false instead of throwing
    console.error('JSON parsing failed in route evaluation:', error);
    return false;
  }
}

/**
 * Extract nested value from object using dot notation
 * Example: getNestedValue({user: {name: "Alice"}}, "user.name") returns "Alice"
 */
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || current === undefined) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }

  return current;
}

/**
 * Apply comparison operator
 */
function applyOperator(
  fieldValue: unknown,
  operator: 'equals' | 'contains' | 'gt' | 'lt',
  compareValue: string
): boolean {
  switch (operator) {
    case 'equals':
      // Convert both to strings for comparison
      return String(fieldValue).toLowerCase() === compareValue.toLowerCase();

    case 'contains':
      // Check if field value contains the compare value (case-insensitive)
      return String(fieldValue).toLowerCase().includes(compareValue.toLowerCase());

    case 'gt':
      // Greater than (numeric comparison)
      const numField = Number(fieldValue);
      const numCompare = Number(compareValue);
      if (isNaN(numField) || isNaN(numCompare)) {
        return false; // Non-numeric values fail
      }
      return numField > numCompare;

    case 'lt':
      // Less than (numeric comparison)
      const numFieldLt = Number(fieldValue);
      const numCompareLt = Number(compareValue);
      if (isNaN(numFieldLt) || isNaN(numCompareLt)) {
        return false; // Non-numeric values fail
      }
      return numFieldLt < numCompareLt;

    default:
      return false;
  }
}
