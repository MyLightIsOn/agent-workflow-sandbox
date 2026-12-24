import OpenAI from 'openai';
import { describe, expect, it } from 'vitest';
import type { CompletionParams, StreamChunk } from '@/lib/providers/base';
import { OpenAICompatibleProvider, UNREACHABLE_MESSAGE } from '@/lib/providers/openai-compatible';

interface Recorded {
  url: string;
  headers: Headers;
  body: Record<string, unknown> | undefined;
}

type Answer = Response | Error | ((signal: AbortSignal) => Response);

/** A fetch that records each request and answers from a queue */
function fakeServer(...queue: Answer[]) {
  const requests: Recorded[] = [];
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const answer = queue.shift();
    if (!answer) throw new Error('unexpected request');
    if (answer instanceof Error) throw answer;
    return typeof answer === 'function' ? answer(init!.signal!) : answer;
  }) as typeof fetch;
  const provider = new OpenAICompatibleProvider(
    { name: 'local', baseUrl: 'http://localhost:1234/v1' },
    { fetch: fakeFetch },
  );
  return { provider, requests };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const completion = () =>
  json({
    model: 'vendor/model-x',
    choices: [{ message: { role: 'assistant', content: 'hello' } }],
    usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 },
  });

const badRequest = (message = 'unsupported parameter') => json({ error: { message } }, 400);

const event = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`;
const delta = (content: string) => event({ choices: [{ delta: { content } }] });

const sse = (...events: string[]) =>
  new Response(`${events.join('')}data: [DONE]\n\n`, {
    headers: { 'content-type': 'text/event-stream' },
  });

const params = (extra: Partial<CompletionParams> = {}): CompletionParams => ({
  model: 'vendor/model-x',
  messages: [{ role: 'user', content: 'hi' }],
  apiKey: 'k',
  ...extra,
});

async function collect(iterator: AsyncIterator<StreamChunk>): Promise<StreamChunk[]> {
  const chunks: StreamChunk[] = [];
  for (let next = await iterator.next(); !next.done; next = await iterator.next()) {
    chunks.push(next.value);
  }
  return chunks;
}

const text = (chunks: StreamChunk[]) => chunks.map((chunk) => chunk.delta).join('');

describe('OpenAICompatibleProvider requests', () => {
  it('sends max_tokens, the model ID and the key to {baseUrl}/chat/completions', async () => {
    const { provider, requests } = fakeServer(completion());

    const response = await provider.complete(params({ maxTokens: 100 }));

    expect(response).toEqual({
      content: 'hello',
      model: 'vendor/model-x',
      usage: { inputTokens: 3, outputTokens: 5, totalTokens: 8 },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('http://localhost:1234/v1/chat/completions');
    expect(requests[0].body).toMatchObject({ model: 'vendor/model-x', max_tokens: 100 });
    expect(requests[0].body).not.toHaveProperty('max_completion_tokens');
    expect(requests[0].headers.get('authorization')).toBe('Bearer k');
  });

  // A server with a strict CORS list of allowed headers would refuse the preflight
  it('sends no x-stainless headers', async () => {
    const { provider, requests } = fakeServer(completion(), sse(delta('hello')), json({ data: [] }));

    await provider.complete(params());
    await collect(provider.stream(params()));
    await provider.refreshModels('k');

    expect(requests).toHaveLength(3);
    for (const { headers } of requests) {
      expect([...headers.keys()].filter((name) => name.startsWith('x-stainless-'))).toEqual([]);
      expect(headers.get('authorization')).toBe('Bearer k');
    }
    expect(requests[0].headers.get('content-type')).toBe('application/json');
  });

  it('sends a placeholder key when none is set', async () => {
    const { provider, requests } = fakeServer(completion());

    await provider.complete(params({ apiKey: '' }));

    expect(requests[0].headers.get('authorization')).toBe('Bearer not-needed');
  });
});

describe('OpenAICompatibleProvider streaming', () => {
  it('asks for usage in the stream and reports it', async () => {
    const { provider, requests } = fakeServer(
      sse(
        delta('hel'),
        delta('lo'),
        event({ choices: [], usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 } }),
      ),
    );

    const chunks = await collect(provider.stream(params({ maxTokens: 100 })));

    expect(requests[0].body).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: 100,
    });
    expect(text(chunks)).toBe('hello');
    expect(chunks.at(-1)).toEqual({
      delta: '',
      done: true,
      usage: { inputTokens: 3, outputTokens: 5, totalTokens: 8 },
    });
  });

  it('finishes a stream that carries no usage with zero tokens', async () => {
    const { provider } = fakeServer(sse(delta('hello')));

    const chunks = await collect(provider.stream(params()));

    expect(chunks.at(-1)?.usage).toEqual({ inputTokens: 0, outputTokens: 0, totalTokens: 0 });
  });

  it('counts usage fields that are missing or not numbers as zero', async () => {
    const { provider } = fakeServer(
      sse(delta('hi'), event({ choices: [], usage: { prompt_tokens: 3, completion_tokens: '5' } })),
    );

    const chunks = await collect(provider.stream(params()));

    expect(chunks.at(-1)?.usage).toEqual({ inputTokens: 3, outputTokens: 0, totalTokens: 0 });
  });

  it('asks again without stream_options when the server answers 400', async () => {
    const { provider, requests } = fakeServer(badRequest(), sse(delta('hello')));

    const chunks = await collect(provider.stream(params({ temperature: 0.5 })));

    expect(requests).toHaveLength(2);
    expect(requests[1].body).not.toHaveProperty('stream_options');
    expect(requests[1].body).toMatchObject({ temperature: 0.5 });
    expect(text(chunks)).toBe('hello');
  });

  it('asks again without a temperature when the server still answers 400', async () => {
    const { provider, requests } = fakeServer(badRequest(), badRequest(), sse(delta('hello')));

    const chunks = await collect(provider.stream(params({ temperature: 0.5 })));

    expect(requests).toHaveLength(3);
    expect(requests[2].body).not.toHaveProperty('stream_options');
    expect(requests[2].body).not.toHaveProperty('temperature');
    expect(text(chunks)).toBe('hello');
  });

  it("throws the server's message after the retries", async () => {
    const { provider, requests } = fakeServer(badRequest(), badRequest(), badRequest('no such model'));

    await expect(collect(provider.stream(params({ temperature: 0.5 })))).rejects.toThrow('no such model');
    expect(requests).toHaveLength(3);
  });

  it('does not ask a third time when no temperature was sent', async () => {
    const { provider, requests } = fakeServer(badRequest(), badRequest('no such model'));

    await expect(collect(provider.stream(params()))).rejects.toThrow('no such model');
    expect(requests).toHaveLength(2);
  });

  it('retries a non-streaming request without the temperature, once', async () => {
    const { provider, requests } = fakeServer(badRequest(), completion());

    const response = await provider.complete(params({ temperature: 0.5 }));

    expect(response.content).toBe('hello');
    expect(requests).toHaveLength(2);
    expect(requests[1].body).not.toHaveProperty('temperature');
  });

  it('does not retry an error other than 400', async () => {
    const { provider, requests } = fakeServer(json({ error: { message: 'overloaded' } }, 503));

    await expect(provider.complete(params({ temperature: 0.5 }))).rejects.toThrow('overloaded');
    expect(requests).toHaveLength(1);
  });

  it('stops when the signal is aborted', async () => {
    // Like a real response body: it stays open and errors when the request is aborted
    const openStream = (signal: AbortSignal) =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(delta('hel')));
            signal.addEventListener('abort', () =>
              controller.error(new DOMException('Aborted', 'AbortError')),
            );
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      );
    const { provider, requests } = fakeServer(openStream);
    const abort = new AbortController();
    const iterator = provider.stream(params({ signal: abort.signal }));

    expect((await iterator.next()).value).toEqual({ delta: 'hel', done: false });
    abort.abort();

    expect((await iterator.next()).done).toBe(true);
    expect(requests).toHaveLength(1);
  });

  it('does not report an aborted request as an unreachable server', async () => {
    const abort = new AbortController();
    const { provider } = fakeServer(() => {
      abort.abort();
      throw new DOMException('Aborted', 'AbortError');
    });

    await expect(provider.complete(params({ signal: abort.signal }))).rejects.toThrow('aborted');
  });

  it('passes an abort on as it is, whatever the key', async () => {
    const abort = new AbortController();
    const { provider } = fakeServer(() => {
      abort.abort();
      throw new DOMException('Aborted', 'AbortError');
    });

    await expect(provider.complete(params({ apiKey: 'was aborted', signal: abort.signal })))
      .rejects.toBeInstanceOf(OpenAI.APIUserAbortError);
  });

  it('reports an unreachable server when a completion cannot be sent', async () => {
    const offline = new TypeError('Failed to fetch');
    const { provider } = fakeServer(offline, offline);

    await expect(provider.complete(params())).rejects.toThrow(UNREACHABLE_MESSAGE);
    await expect(collect(provider.stream(params()))).rejects.toThrow(UNREACHABLE_MESSAGE);
  });
});

describe('OpenAICompatibleProvider replies that are not completions', () => {
  const NOT_A_COMPLETION = "The server's reply was not a chat completion. Check the base URL.";
  const html = () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } });

  it.each([
    ['an error', () => json({ error: 'model is loading' }), `${NOT_A_COMPLETION} model is loading`],
    ['an empty object', () => json({}), NOT_A_COMPLETION],
    ['a web page', html, NOT_A_COMPLETION],
  ])('fails a completion answered with 200 and %s', async (_, reply, message) => {
    const { provider } = fakeServer(reply());

    await expect(provider.complete(params())).rejects.toThrow(message);
  });

  it.each([
    ['an error', () => json({ error: { message: 'model is loading' } }), `${NOT_A_COMPLETION} model is loading`],
    ['a web page', html, NOT_A_COMPLETION],
    ['no events', () => sse(), NOT_A_COMPLETION],
  ])('fails a stream answered with 200 and %s', async (_, reply, message) => {
    const { provider } = fakeServer(reply());

    await expect(collect(provider.stream(params()))).rejects.toThrow(message);
  });

  it('accepts a reply whose content is empty', async () => {
    const { provider } = fakeServer(json({ choices: [{ message: { content: '' } }] }), sse(delta('')));

    await expect(provider.complete(params())).resolves.toMatchObject({ content: '' });
    await expect(collect(provider.stream(params()))).resolves.toMatchObject([{ done: true }]);
  });
});

describe('OpenAICompatibleProvider error messages', () => {
  it.each([
    ['message', { object: 'error', message: 'model not found' }],
    ['detail', { detail: 'model not found' }],
  ])("reads the server's message from a top-level %s", async (_, body) => {
    const { provider } = fakeServer(json(body, 404), json(body, 404), json(body, 404));

    await expect(provider.complete(params())).rejects.toThrow('404 model not found');
    await expect(collect(provider.stream(params()))).rejects.toThrow('404 model not found');
    await expect(provider.refreshModels('k')).rejects.toThrow('404 model not found');
  });

  it('does not take a very short key out of the message, which it would garble', async () => {
    const { provider } = fakeServer(json({ error: { message: 'model not found' } }, 404));

    await expect(provider.complete(params({ apiKey: 'o' }))).rejects.toThrow('404 model not found');
  });

  it('leaves the API key and the base URL out of a message the server echoes them in', async () => {
    const echo = 'bad key sk-secret at http://localhost:1234/v1/models';
    const refused = () => json({ error: { message: echo } }, 401);
    const { provider } = fakeServer(
      refused(),
      refused(),
      refused(),
      json({ error: echo }),
      json({ error: echo }),
      sse(event({ error: { message: echo } })),
    );
    const secret = params({ apiKey: 'sk-secret' });

    const calls = [
      () => provider.complete(secret),
      () => collect(provider.stream(secret)),
      () => provider.refreshModels('sk-secret'),
      () => provider.complete(secret),
      () => collect(provider.stream(secret)),
      () => collect(provider.stream(secret)),
    ];
    for (const call of calls) {
      const error: Error = await call().then(
        () => expect.unreachable(),
        (thrown) => thrown,
      );
      expect(error.message).toContain('bad key [API key] at [base URL]/models');
      expect(error.message).not.toContain('sk-secret');
      expect(error.message).not.toContain('localhost');
    }
  });
});

describe('OpenAICompatibleProvider models', () => {
  it('lists models from {baseUrl}/models', async () => {
    const { provider, requests } = fakeServer(json({ data: [{ id: 'a' }, { id: 'vendor/b' }] }));

    await expect(provider.refreshModels('k')).resolves.toBe(2);

    expect(requests[0].url).toBe('http://localhost:1234/v1/models');
    expect(provider.models).toEqual(
      ['a', 'vendor/b'].map((id) => ({
        id,
        displayName: id,
        provider: 'local',
        contextWindow: 0,
        inputPricePerMillion: 0,
        outputPricePerMillion: 0,
      })),
    );
  });

  it('keeps an empty list and throws when /models is 404', async () => {
    const { provider } = fakeServer(json({ error: { message: 'no such route' } }, 404));

    await expect(provider.refreshModels('')).rejects.toThrow(/404 no such route/);
    expect(provider.models).toEqual([]);
  });

  it('keeps an empty list and throws when /models has another shape', async () => {
    const { provider } = fakeServer(json({ models: ['a'] }));

    await expect(provider.refreshModels('')).rejects.toThrow('did not answer with a list of models');
    expect(provider.models).toEqual([]);
  });

  it('reports an unreachable server', async () => {
    const { provider } = fakeServer(new TypeError('Failed to fetch'));

    await expect(provider.refreshModels('')).rejects.toThrow(UNREACHABLE_MESSAGE);
  });

  it('accepts a key when the models can be listed, and only then', async () => {
    const { provider } = fakeServer(json({ data: [] }), json({ error: { message: 'bad key' } }, 401));

    await expect(provider.validateApiKey('k')).resolves.toBe(true);
    await expect(provider.validateApiKey('wrong')).resolves.toBe(false);
  });

  it('costs nothing', () => {
    const { provider } = fakeServer();

    expect(
      provider.calculateCost('a', { inputTokens: 1e6, outputTokens: 1e6, totalTokens: 2e6 }),
    ).toBe(0);
  });
});
