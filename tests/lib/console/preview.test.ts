import { describe, it, expect } from 'vitest';
import { previewText } from '@/lib/console/preview';

describe('previewText', () => {
  it('returns short text unchanged', () => {
    expect(previewText('short **text**', 300)).toBe('short **text**');
  });

  it('cuts between words', () => {
    expect(previewText('one two three four five six seven', 20)).toBe('one two three four…');
  });

  it('cuts mid-word when there is no word boundary near the limit', () => {
    expect(previewText('a ' + 'x'.repeat(50), 20)).toBe('a ' + 'x'.repeat(18) + '…');
  });

  it('closes bold text left open by the cut', () => {
    const text = 'Summary: **the most important finding of all** and then some more words';
    expect(previewText(text, 30)).toBe('Summary: **the most important…**');
  });

  it('leaves balanced bold alone', () => {
    expect(previewText('**Done.** The rest of the report goes on for a while', 30)).toBe('**Done.** The rest of the…');
  });

  it('drops an opening marker with nothing after it', () => {
    expect(previewText('The answer is here: **bold words follow', 22)).toBe('The answer is here:…');
  });

  it('closes inline code left open by the cut', () => {
    expect(previewText('Run `pnpm install --frozen-lockfile` first, then build', 22)).toBe('Run `pnpm install…`');
  });

  it('closes a fenced block left open by the cut', () => {
    const text = 'Code:\n```js\nconst a = 1;\nconst b = 2;\nconst c = 3;\n```\nDone';
    expect(previewText(text, 30)).toBe('Code:\n```js\nconst a = 1;\nconst\n…\n```\n');
  });

  it('does not count asterisks inside finished code as bold', () => {
    const text = 'Use `a ** b` for powers, and remember that it binds tightly';
    expect(previewText(text, 40)).toBe('Use `a ** b` for powers, and remember…');
  });
});
