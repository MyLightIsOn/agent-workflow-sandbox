// lib/tools/web-search/plain-text.ts

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

function decodeEntity(entity: string, body: string): string {
  if (body[0] === "#") {
    const hex = body[1] === "x" || body[1] === "X";
    const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) return entity;
    return String.fromCodePoint(code);
  }
  return NAMED_ENTITIES[body] ?? entity;
}

/**
 * Turns a search API's HTML snippet into plain text: tags are removed
 * (`<strong>Quantum</strong>` → `Quantum`) and HTML entities are decoded.
 * Tags are removed before entities are decoded, so an escaped `&lt;b&gt;`
 * comes out as the literal text `<b>`.
 */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<\/?[a-zA-Z][^<>]*>/g, "")
    .replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z]+);/g, decodeEntity)
    .replace(/[ \t]+/g, " ")
    .trim();
}
