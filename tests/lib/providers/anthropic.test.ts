import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/sdk', async (original) => {
  // The real error classes, which the provider tells failures apart by
  const { AuthenticationError, RateLimitError, InternalServerError, APIError } =
    await original<typeof import('@anthropic-ai/sdk')>();
  return {
    default: class {
      static AuthenticationError = AuthenticationError;
      static RateLimitError = RateLimitError;
      static InternalServerError = InternalServerError;
      static APIError = APIError;
      messages = { create };
    },
    APIError,
  };
});

import { APIError } from '@anthropic-ai/sdk';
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

describe('Anthropic, when a model rejects the temperature', () => {
  const refusal = (status: number, message: string) =>
    APIError.generate(status, { error: { message } }, undefined, new Headers());
  const rejected = () => refusal(400, '`temperature` is not supported by this model');
  const temperatures = () => create.mock.calls.map(([body]) => body.temperature);
  const reply = { content: [{ type: 'text', text: 'hello' }], usage: { input_tokens: 1, output_tokens: 1 } };

  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    create.mockReset();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it('asks again without it, for a completion', async () => {
    create.mockRejectedValueOnce(rejected()).mockResolvedValueOnce(reply);
    await expect(anthropic.complete(params('claude-unlisted'))).resolves.toMatchObject({ content: 'hello' });
    expect(temperatures()).toEqual([0.3, undefined]);
  });

  it('asks again without it, for a stream', async () => {
    create.mockRejectedValueOnce(rejected()).mockResolvedValueOnce((async function* () {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hello' } };
    })());
    const first = await anthropic.stream(params('claude-unlisted')).next();
    expect(first.value).toEqual({ delta: 'hello', done: false });
    expect(temperatures()).toEqual([0.3, undefined]);
  });

  it('asks only once more', async () => {
    create.mockRejectedValue(rejected());
    await expect(anthropic.complete(params('claude-unlisted'))).rejects.toThrow('Anthropic API error');
    expect(create).toHaveBeenCalledTimes(2);
  });

  it.each([[400, 'max_tokens is too large'], [404, 'no model at this temperature']])(
    'does not ask again for another error (%i %s)', async (status, message) => {
      create.mockRejectedValue(refusal(status, message));
      await expect(anthropic.complete(params('claude-unlisted'))).rejects.toThrow(message);
      expect(create).toHaveBeenCalledTimes(1);
    });
});
