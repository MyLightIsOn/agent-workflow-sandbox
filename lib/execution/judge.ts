/** What the router's and the loop's LLM judge calls have in common */

/**
 * Token limit for one judge reply. The answer is a word or two, but a model that
 * thinks by default spends its thinking from the same limit. Anthropic's guide
 * says to add about 1,024 for classifiers:
 * https://platform.claude.com/docs/en/models/sonnet-5-6/migration-guide#thinking-off-use-cases
 */
export const JUDGE_MAX_TOKENS = 1024;

/** The judge's answer, trimmed. An empty reply is a failure, never a decision */
export function judgeReply(content: string): string {
  const reply = content.trim();
  if (!reply) throw new Error('The judge model returned no text.');
  return reply;
}
