/**
 * Splits a console line into the parts the console treats differently: a
 * header ("🤖 Writer (model)"), the model's text, and a cost footer. Only the
 * text is a candidate for markdown rendering.
 */
export interface LogParts {
  header: string;
  body: string;
  footer: string;
}

const FINAL_PREFIX = '📦 Final: ';

/** Null for lines that carry no model text (status lines, tool output, errors) */
export function splitLog(log: string): LogParts | null {
  if (log.startsWith(FINAL_PREFIX)) {
    const body = log.slice(FINAL_PREFIX.length);
    return body.trim() ? { header: FINAL_PREFIX.trimEnd(), body, footer: '' } : null;
  }

  if (log.startsWith('🤖')) {
    const lines = log.split('\n');
    const hasFooter = lines.length > 2 && lines[lines.length - 1].startsWith('💰');
    const body = lines.slice(1, hasFooter ? -1 : undefined).join('\n');
    if (!body.trim()) return null;
    return { header: lines[0], body, footer: hasFooter ? lines[lines.length - 1] : '' };
  }

  return null;
}

/**
 * Whether text is worth rendering as markdown. Deliberately strict: an agent
 * that writes code returns it as plain text, and rendering that as markdown
 * would join its lines and eat its asterisks and underscores. Only syntax that
 * plain prose and code rarely contain counts: a heading, bold text, a table
 * separator row or a fenced block.
 */
export function looksLikeMarkdown(text: string): boolean {
  return (
    /^#{1,6} +\S/m.test(text) ||
    /\*\*[^\s*][^*\n]*\*\*/.test(text) ||
    /^\|? *:?-{3,}:? *\|/m.test(text) ||
    /^```/m.test(text)
  );
}
