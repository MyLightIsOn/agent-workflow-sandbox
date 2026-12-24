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

/** The SDK insists on a key; a local server ignores whatever it is sent */
const PLACEHOLDER_KEY = 'not-needed';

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

/** An abort is an APIUserAbortError, not a connection error, so it passes through */
function toUserError(error: unknown): unknown {
  return error instanceof OpenAI.APIConnectionError
    ? new Error(UNREACHABLE_MESSAGE, { cause: error })
    : error;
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
      if (statusOf(error) !== 400 || i === attempts.length - 1) throw toUserError(error);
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
      fetch: this.fetch,
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });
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
    const client = this.createClient(params.apiKey);
    const response = await withFallbacks({ temperature: params.temperature }, (extras) =>
      client.chat.completions.create(
        { ...this.body(params), ...extras, stream: false },
        { signal: params.signal },
      ),
    );

    return {
      content: response.choices?.[0]?.message?.content || '',
      usage: toUsage(response.usage),
      model: response.model || params.model,
    };
  }

  async *stream(params: CompletionParams): AsyncIterator<StreamChunk> {
    const client = this.createClient(params.apiKey);
    const stream = await withFallbacks(
      { temperature: params.temperature, stream_options: { include_usage: true } },
      (extras) =>
        client.chat.completions.create(
          { ...this.body(params), ...extras, stream: true },
          { signal: params.signal },
        ),
    );

    let usage = toUsage(undefined);
    for await (const chunk of stream) {
      if (chunk.usage) usage = toUsage(chunk.usage);
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) yield { delta, done: false };
    }

    // The SDK ends an aborted stream quietly; a cut-off reply must not look finished
    if (params.signal?.aborted) return;
    yield { delta: '', done: true, usage };
  }

  async refreshModels(apiKey: string, signal?: AbortSignal): Promise<number> {
    let response: unknown;
    try {
      // Not `models.list()`, which reads any other shape as an empty list
      response = await this.createClient(apiKey).get('/models', { signal });
    } catch (error) {
      if (statusOf(error) === undefined) throw toUserError(error);
      throw new Error(`Could not list the models of ${this.name}: ${(error as Error).message}`, {
        cause: error,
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
