/**
 * The start of a long text, for a console line that points at the full text
 * elsewhere. The cut falls between words, and markdown left open by the cut
 * (bold, inline code, a fenced block) is closed, so the console never shows
 * a stray `**` or renders the rest of the line as code.
 */
export function previewText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;

  let cut = text.slice(0, maxChars);
  // Back up to the end of the last whole word, unless that loses too much
  if (/\S/.test(text[maxChars] ?? '')) {
    const lastSpace = cut.search(/\s\S*$/);
    if (lastSpace > maxChars * 0.6) cut = cut.slice(0, lastSpace);
  }
  cut = cut.trimEnd();

  const fences = (cut.match(/^```/gm) ?? []).length;
  if (fences % 2 === 1) return `${cut}\n…\n\`\`\`\n`;

  // Markers inside finished code are text, not markup
  const prose = cut.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const openCode = (prose.match(/`/g) ?? []).length % 2 === 1;
  const openBold = !openCode && (prose.match(/\*\*/g) ?? []).length % 2 === 1;
  // A cut that lands on the opening marker leaves nothing to close
  if (openBold && cut.endsWith('**')) return `${cut.slice(0, -2).trimEnd()}…`;
  if (openCode && cut.endsWith('`')) return `${cut.slice(0, -1).trimEnd()}…`;

  return `${cut}…${openCode ? '`' : ''}${openBold ? '**' : ''}`;
}
