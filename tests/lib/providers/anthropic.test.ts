import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create };
  },
}));

import anthropic from '@/lib/providers/anthropic';

const params = (model: string) => ({
  model, apiKey: 'k', temperature: 0.3, messages: [{ role: 'user' as const, content: 'Hi' }],
});

/** The temperature in the last request, for a completion and for a stream */
async function sentTemperatures(model: string) {
  create.mockResolvedValueOnce({ content: [], usage: { input_tokens: 1, output_tokens: 1 }, model });
  await anthropic.complete(params(model));
  create.mockResolvedValueOnce((async function* () {})());
  await anthropic.stream(params(model)).next();
  return create.mock.calls.map(([body]) => body.temperature);
}

describe('Anthropic temperature', () => {
  beforeEach(() => create.mockReset());

  it('is not sent to a model that rejects one', async () => {
    expect(await sentTemperatures('claude-haiku-5-5')).toEqual([undefined, undefined]);
  });

  it('is sent to a model that takes one', async () => {
    expect(await sentTemperatures('claude-sonnet-4-6')).toEqual([0.3, 0.3]);
  });

  it('is sent to a model that is not in the table', async () => {
    expect(await sentTemperatures('claude-unlisted')).toEqual([0.3, 0.3]);
  });
});
