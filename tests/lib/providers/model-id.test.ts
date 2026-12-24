import { describe, it, expect } from 'vitest';
import { formatModel, parseModel } from '@/lib/providers/model-id';

describe('parseModel', () => {
  it.each([
    ['openai/gpt-6-luna', { provider: 'openai', id: 'gpt-6-luna' }],
    ['openrouter/meta-llama/llama-3.1-70b', { provider: 'openrouter', id: 'meta-llama/llama-3.1-70b' }],
    ['ollama/llama3.2:latest', { provider: 'ollama', id: 'llama3.2:latest' }],
  ])('parses %s', (model, parsed) => expect(parseModel(model)).toEqual(parsed));

  it.each(['', 'gpt-4o', '/gpt-4o', 'openai/', '/'])('returns null for %j', (model) =>
    expect(parseModel(model)).toBeNull());
});

describe('formatModel', () => {
  it('formats what it parses', () =>
    expect(formatModel('openrouter', 'meta-llama/llama-3.1-70b')).toBe('openrouter/meta-llama/llama-3.1-70b'));
});
