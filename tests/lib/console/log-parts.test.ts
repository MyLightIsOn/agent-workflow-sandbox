import { describe, it, expect } from 'vitest';
import { looksLikeMarkdown, splitLog } from '@/lib/console/log-parts';

describe('splitLog', () => {
  it('separates an agent line into header, text and cost', () => {
    expect(splitLog('🤖 Writer (openai/gpt-6-luna)\n# Title\n\nBody\n💰 Cost: $0.000100 | Tokens: 20')).toEqual({
      header: '🤖 Writer (openai/gpt-6-luna)',
      body: '# Title\n\nBody',
      footer: '💰 Cost: $0.000100 | Tokens: 20',
    });
  });

  it('handles an agent line with no cost yet (mock, or still streaming)', () => {
    expect(splitLog('🤖 Writer (m) [MOCK]\nSome **text**▌')).toEqual({
      header: '🤖 Writer (m) [MOCK]', body: 'Some **text**▌', footer: '',
    });
  });

  it('separates the final output from its label', () => {
    expect(splitLog('📦 Final: ## Report\n- a')).toEqual({ header: '📦 Final:', body: '## Report\n- a', footer: '' });
  });

  it('leaves other lines alone', () => {
    expect(splitLog('✅ Done.')).toBeNull();
    expect(splitLog('🔧 Run Code [code-exec] — exit code 0\n**not model text**')).toBeNull();
    expect(splitLog('🤖 Writer (m)')).toBeNull();
  });
});

describe('looksLikeMarkdown', () => {
  it('recognises headings, bold text, tables and fenced blocks', () => {
    expect(looksLikeMarkdown('# Summary\ntext')).toBe(true);
    expect(looksLikeMarkdown('The **key finding** is this.')).toBe(true);
    expect(looksLikeMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |')).toBe(true);
    expect(looksLikeMarkdown('Here:\n```js\nx\n```')).toBe(true);
  });

  it('does not treat code or plain prose as markdown', () => {
    expect(looksLikeMarkdown('const a = b * c * d;\nconsole.log(a ** 2);')).toBe(false);
    expect(looksLikeMarkdown('/**\n * Adds numbers\n */\nfunction add(a, b) { return a + b; }')).toBe(false);
    expect(looksLikeMarkdown('#!/usr/bin/env node\nconsole.log(1)')).toBe(false);
    expect(looksLikeMarkdown('Just a sentence.\n1. first\n2. second')).toBe(false);
  });
});
