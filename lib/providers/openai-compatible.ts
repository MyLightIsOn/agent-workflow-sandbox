/**
 * Provider for a server that speaks the OpenAI chat completions API (OpenRouter,
 * LM Studio, vLLM). One instance per endpoint; this file registers nothing.
 */

import OpenAI from 'openai';
import type {
  CompletionParams,
  CompletionResponse,
  ModelConfig,
  ModelProvider,
  StreamChunk,
  TokenUsage,
} from './base';

export const UNREACHABLE_MESSAGE =
  'Could not reach the server. A local server has to allow requests from this page (CORS).';

const NOT_A_COMPLETION = "The server's reply was not a chat completion. Check the base URL.";

/** The SDK insists on a key; a local server ignores whatever it is sent */
const PLACEHOLDER_KEY = 'not-needed';

/** A shorter key is no secret, and taking it out would garble the message */
const MIN_REDACTED_KEY = 8;

/**
 * The SDK's telemetry headers, removed (null) from every request: a server whose CORS
 * policy does not allow them refuses the preflight. Check the list when updating `openai`.
 */
const NO_SDK_HEADERS = Object.fromEntries(
  ['arch', 'lang', 'os', 'package-version', 'retry-count', 'runtime', 'runtime-version', 'timeout'].map(
    (name) => [`x-stainless-${name}`, null],
  ),
);

/** What a request may carry that some servers reject with a 400 */
interface Extras {
  temperature?: number;
  stream_options?: { include_usage: true };
}

const statusOf = (error: unknown) => (error instanceof OpenAI.APIError ? error.status : undefined);

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

function toUsage(usage: OpenAI.CompletionUsage | null | undefined): TokenUsage {
  return {
    inputTokens: count(usage?.prompt_tokens),
    outputTokens: count(usage?.completion_tokens),
    totalTokens: count(usage?.total_tokens),
  };
}

/** The reason a reply body gives, wherever the server puts it */
function serverMessage(body: unknown): string | undefined {
  const { error, message, detail } = (body ?? {}) as Record<string, unknown>;
  const reason = (error as { message?: unknown } | null | undefined)?.message ?? error ?? message ?? detail;
  if (reason === undefined || reason === null || reason === '') return undefined;
  return typeof reason === 'string' ? reason : JSON.stringify(reason);
}

/** A 200 reply that holds no completion. `reason` is the server's text, already redacted */
class NotACompletionError extends Error {
  constructor(reason: string | undefined) {
    super(reason ? `${NOT_A_COMPLETION} ${reason}` : NOT_A_COMPLETION);
  }
}

/**
 * The SDK reads an error's text only from under `error`, and reports a body without that
 * key as no body. Such a reply is handed to the SDK with its `message` or `detail` there.
 */
function withErrorKey(send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init);
    if (response.ok) return response;
    const body: unknown = await response.clone().json().catch(() => undefined);
    const message = serverMessage(body);
    if (!message || (body as { error?: unknown }).error) return response;
    return new Response(JSON.stringify({ error: { message } }), {
      status: response.status,
      headers: response.headers,
    });
  };
}

/**
 * Sends the request, and on a 400 sends it again with less: first without
 * `stream_options`, then without the temperature.
 */
async function withFallbacks<T>(extras: Extras, request: (extras: Extras) => Promise<T>): Promise<T> {
  const attempts = [extras];
  const { stream_options, ...withoutStreamOptions } = extras;
  if (stream_options) attempts.push(withoutStreamOptions);
  if (extras.temperature !== undefined) attempts.push({});

  for (let i = 0; ; i++) {
    try {
      return await request(attempts[i]);
    } catch (error) {
      if (statusOf(error) !== 400 || i === attempts.length - 1) throw error;
    }
  }
}

export class OpenAICompatibleProvider implements ModelProvider {
  readonly name: string;
  readonly baseUrl: string;
  models: ModelConfig[] = [];
  supportsStreaming = true;
  requiresApiKey = false;
  pricing = 'unknown' as const;

  private readonly fetch?: typeof fetch;

  constructor(endpoint: { name: string; baseUrl: string }, options: { fetch?: typeof fetch } = {}) {
    this.name = endpoint.name;
    this.baseUrl = endpoint.baseUrl;
    this.fetch = options.fetch;
  }

  private createClient(apiKey: string): OpenAI {
    return new OpenAI({
      apiKey: apiKey || PLACEHOLDER_KEY,
      baseURL: this.baseUrl,
      // Left unset, the SDK reads these from the environment and sends them to this server
      organization: null,
      project: null,
      defaultHeaders: NO_SDK_HEADERS,
      // Looked up at call time, and called unbound, as a browser requires of `fetch`
      fetch: withErrorKey(this.fetch ?? ((input, init) => fetch(input, init))),
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });
  }

  /**
   * What to throw for a failed request. A server or proxy may echo the key or the address
   * in its message, and a run stores the message, so both are taken out of the server's
   * text. This file's own messages are left as written.
   */
  private userError(error: unknown, apiKey: string): unknown {
    // The SDK's own words, with nothing from the server in them
    if (error instanceof OpenAI.APIUserAbortError) return error;
    if (error instanceof OpenAI.APIConnectionError) {
      return new Error(UNREACHABLE_MESSAGE, { cause: error });
    }
    if (!(error instanceof Error) || error instanceof NotACompletionError) return error;
    const message = this.redact(error.message, apiKey);
    // A new error, because the old one's stack and body still hold what was taken out
    return message === error.message ? error : new Error(message);
  }

  private redact(text: string, apiKey: string): string {
    const withoutUrl = text.replaceAll(this.baseUrl.replace(/\/+$/, ''), '[base URL]');
    return apiKey.length >= MIN_REDACTED_KEY ? withoutUrl.replaceAll(apiKey, '[API key]') : withoutUrl;
  }

  private notACompletion(body: unknown, apiKey: string): NotACompletionError {
    const reason = serverMessage(body);
    return new NotACompletionError(reason && this.redact(reason, apiKey));
  }

  /** The parts of the request body that are the same with and without streaming */
  private body(params: CompletionParams) {
    return {
      model: params.model,
      messages: params.messages,
      // Compatible servers know `max_tokens`; many ignore `max_completion_tokens`
      max_tokens: params.maxTokens,
    };
  }

  async complete(params: CompletionParams): Promise<CompletionResponse> {
    try {
      const client = this.createClient(params.apiKey);
      const response = await withFallbacks({ temperature: params.temperature }, (extras) =>
        client.chat.completions.create(
          { ...this.body(params), ...extras, stream: false },
          { signal: params.signal },
        ),
      );
      // A server may report a failure with a 200, and a wrong base URL may answer anything
      const choice = response.choices?.[0];
      if (!choice) throw this.notACompletion(response, params.apiKey);

      return {
        content: choice.message?.content || '',
        usage: toUsage(response.usage),
        model: response.model || params.model,
      };
    } catch (error) {
      throw this.userError(error, params.apiKey);
    }
  }

  async *stream(params: CompletionParams): AsyncIterator<StreamChunk> {
    try {
      const client = this.createClient(params.apiKey);
      const { data: chunks, response } = await withFallbacks(
        { temperature: params.temperature, stream_options: { include_usage: true } },
        (extras) =>
          client.chat.completions
            .create({ ...this.body(params), ...extras, stream: true }, { signal: params.signal })
            .withResponse(),
      );
      // A plain JSON reply holds no events; a copy is kept for the reason it may give
      const plain = response.headers.get('content-type')?.startsWith('application/json')
        ? response.clone()
        : undefined;

      let usage = toUsage(undefined);
      let replied = false;
      for await (const chunk of chunks) {
        if (chunk.usage) usage = toUsage(chunk.usage);
        const choice = chunk.choices?.[0];
        if (!choice) continue;
        replied = true;
        const delta = choice.delta?.content;
        if (delta) yield { delta, done: false };
      }

      // The SDK ends an aborted stream quietly; a cut-off reply must not look finished
      if (params.signal?.aborted) return;
      if (!replied) {
        throw this.notACompletion(await plain?.json().catch(() => undefined), params.apiKey);
      }
      yield { delta: '', done: true, usage };
    } catch (error) {
      throw this.userError(error, params.apiKey);
    }
  }

  async refreshModels(apiKey: string, signal?: AbortSignal): Promise<number> {
    let response: unknown;
    try {
      // Not `models.list()`, which reads any other shape as an empty list
      response = await this.createClient(apiKey).get('/models', { signal });
    } catch (error) {
      const thrown = this.userError(error, apiKey);
      if (statusOf(error) === undefined) throw thrown;
      // `thrown` is the original only when nothing had to be taken out of it
      throw new Error(`Could not list the models of ${this.name}: ${(thrown as Error).message}`, {
        cause: thrown,
      });
    }

    const listed = (response as { data?: unknown } | null)?.data;
    const ids = Array.isArray(listed)
      ? listed.map((model) => (model as { id?: unknown } | null)?.id)
      : undefined;
    if (!ids?.every((id): id is string => typeof id === 'string')) {
      throw new Error(`Could not list the models of ${this.name}: the server did not answer with a list of models.`);
    }

    this.models = ids.map((id) => ({
      id,
      displayName: id,
      provider: this.name,
      contextWindow: 0,
      inputPricePerMillion: 0,
      outputPricePerMillion: 0,
    }));
    return this.models.length;
  }

  async validateApiKey(apiKey: string): Promise<boolean> {
    try {
      await this.refreshModels(apiKey);
      return true;
    } catch {
      return false;
    }
  }

  /** No price is known for a model on an endpoint (`pricing`) */
  calculateCost(_modelId: string, _tokens: TokenUsage): number {
    return 0;
  }
}
