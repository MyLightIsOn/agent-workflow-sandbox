/**
 * Loop Break Condition Evaluation
 *
 * Evaluates whether a loop should break based on configured break conditions.
 * Supports keyword matching and LLM-based judging.
 */

import type { LoopBreakCondition, KeywordBreakCondition, LLMJudgeBreakCondition } from "@/types/loop";
import { isAlwaysBreakCondition, isKeywordBreakCondition, isLLMJudgeBreakCondition } from "@/types/loop";
import { getProvider } from "@/lib/providers/registry";
import { getApiKey } from "@/lib/storage/api-keys";
import { needsApiKey, unknownProviderMessage } from "@/lib/providers/model-lookup";
import { formatModel } from "@/lib/providers/model-id";
import type { Message } from "@/lib/providers/base";
import { JUDGE_MAX_TOKENS, judgeReply } from "./judge";

/** Tokens and cost of one LLM judge call */
/** What the judge was given (reported before the call is made) */
export interface LLMBreakCall {
  model: string;
  messages: Message[];
  temperature: number;
  maxTokens: number;
}

export interface LLMBreakUsage {
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
}

/**
 * Evaluates whether a loop should break based on the current break condition.
 *
 * @param breakCondition - The break condition configuration
 * @param input - The current loop output to evaluate
 * @param iteration - The current iteration number (1-indexed)
 * @param onLLMUsage - Optional callback with the tokens and cost of an LLM judge call
 * @returns Promise<boolean> - true if loop should break, false to continue
 */
export async function shouldBreakLoop(
  breakCondition: LoopBreakCondition | undefined,
  input: string,
  iteration: number,
  onLLMUsage?: (usage: LLMBreakUsage) => void,
  onLLMCall?: (call: LLMBreakCall) => void
): Promise<boolean> {
  // No break condition or 'always' type means never break early
  if (!breakCondition || isAlwaysBreakCondition(breakCondition)) {
    return false;
  }

  // Keyword-based break condition
  if (isKeywordBreakCondition(breakCondition)) {
    return evaluateKeywordBreak(input, breakCondition);
  }

  // LLM judge break condition
  if (isLLMJudgeBreakCondition(breakCondition)) {
    // A mock judge makes no model call and never breaks
    if (breakCondition.mode === 'mock') return false;
    return await evaluateLLMBreak(input, breakCondition, iteration, onLLMUsage, onLLMCall);
  }

  // Unknown condition type
  return false;
}

/**
 * Evaluates keyword break condition.
 * Checks if input contains any of the specified keywords (case-insensitive by default).
 *
 * @param input - The text to search for keywords
 * @param condition - The keyword break condition configuration
 * @returns boolean - true if any keyword is found
 */
export function evaluateKeywordBreak(
  input: string,
  condition: KeywordBreakCondition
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

  // Check if any keyword is found (substring match)
  return keywords.some(keyword => searchText.includes(keyword));
}

/**
 * Evaluates LLM judge break condition.
 * Calls an LLM to decide whether the loop should break based on current output.
 *
 * @param input - The current loop output
 * @param condition - The LLM judge configuration
 * @param iteration - The current iteration number
 * @param onLLMUsage - Optional callback with the tokens and cost of the call
 * @returns Promise<boolean> - true if LLM says "BREAK", false if "CONTINUE"
 *   (also when the call fails)
 * @throws if no provider has the condition's provider name, it needs a key and has none,
 *   or the reply has no text
 */
export async function evaluateLLMBreak(
  input: string,
  condition: LLMJudgeBreakCondition,
  iteration: number,
  onLLMUsage?: (usage: LLMBreakUsage) => void,
  onLLMCall?: (call: LLMBreakCall) => void
): Promise<boolean> {
  // Outside the try: a provider that does not exist or has no key fails the loop node,
  // as it does an agent or a router. Another pass could not get past it, and would
  // pay for the live agents in the loop's body
  const provider = getProvider(condition.provider);
  if (!provider) {
    throw new Error(unknownProviderMessage(condition.provider));
  }
  const apiKey = getApiKey(condition.provider);
  if (!apiKey && needsApiKey(condition.provider)) {
    throw new Error(`No API key found for provider "${condition.provider}"`);
  }

  let content: string;
  try {
    // Construct prompt for LLM
    const llmPrompt = `${condition.prompt}

Current iteration: ${iteration}
Current output:
${input}

Should we break the loop? Respond with only "BREAK" or "CONTINUE".`;

    const messages: Message[] = [{ role: "user", content: llmPrompt }];
    const temperature = 0.3; // Low temperature for consistent decisions
    const maxTokens = JUDGE_MAX_TOKENS;
    onLLMCall?.({ model: formatModel(condition.provider, condition.model), messages, temperature, maxTokens });

    // Call LLM (non-streaming)
    const response = await provider.complete({
      model: condition.model,
      messages,
      temperature,
      maxTokens,
      apiKey
    });

    if (onLLMUsage) {
      // A model without a price must not change the loop's decision
      let costUsd = 0;
      try {
        costUsd = provider.calculateCost(condition.model, response.usage);
      } catch {
        // unknown model: tokens are still counted, at zero cost
      }
      onLLMUsage({
        promptTokens: response.usage.inputTokens,
        completionTokens: response.usage.outputTokens,
        costUsd,
      });
    }

    content = response.content;
  } catch (error) {
    // Handle API errors gracefully - continue loop on error
    console.error(`[Loop Evaluator] Error calling LLM judge:`, error);
    return false;
  }

  // Outside the try: no text is not a decision to continue, so it fails the node
  return judgeReply(content).toUpperCase().includes("BREAK");
}
