import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getProvider, registerProvider, unregisterProvider } from '@/lib/providers/registry';
import { syncEndpointProviders } from '@/lib/providers';
import { OpenAICompatibleProvider } from '@/lib/providers/openai-compatible';
import { saveEndpoints, type Endpoint } from '@/lib/storage/endpoints';
import { setApiKey } from '@/lib/storage/api-keys';
import type { ModelProvider } from '@/lib/providers/base';

// Importing the providers makes Ollama look for its models at once, so `fetch`
// has to be a stub before the imports run
const noOllamaModels = vi.hoisted(() => {
  const reply = () => new Response(JSON.stringify({ models: [] }));
  vi.stubGlobal('fetch', async () => reply());
  return reply;
});

const BUILT_IN = ['openai', 'anthropic', 'google', 'ollama'];

const local: Endpoint = { name: 'local', baseUrl: 'http://localhost:1234/v1' };

const modelList = () =>
  new Response(JSON.stringify({ data: [{ id: 'meta/llama' }] }), {
    headers: { 'content-type': 'application/json' },
  });

const fetchMock = vi.fn<typeof fetch>();

// The tests run in Node, which has neither a window nor localStorage
beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) =>
    String(input).endsWith('/api/tags') ? noOllamaModels() : modelList(),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  // An empty list takes every endpoint provider out of the registry again
  saveEndpoints([]);
  syncEndpointProviders();
  unregisterProvider('local');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('syncEndpointProviders', () => {
  it('registers a provider for each stored endpoint', () => {
    saveEndpoints([local, { name: 'other', baseUrl: 'https://example.com/v1' }]);

    expect(syncEndpointProviders()).toEqual(['local', 'other']);

    const provider = getProvider('local');
    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
    expect((provider as OpenAICompatibleProvider).baseUrl).toBe(local.baseUrl);
    expect(getProvider('other')).toBeInstanceOf(OpenAICompatibleProvider);
  });

  it('fetches the model list of a new endpoint with its stored key', async () => {
    saveEndpoints([local]);
    setApiKey('local', 'local-key');

    syncEndpointProviders();

    await vi.waitFor(() => expect(getProvider('local')!.models.map((m) => m.id)).toEqual(['meta/llama']));
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://localhost:1234/v1/models');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer local-key');
  });

  it('keeps the same instance, and fetches nothing, when storage has not changed', async () => {
    saveEndpoints([local]);
    syncEndpointProviders();
    const first = getProvider('local')!;
    await vi.waitFor(() => expect(first.models).toHaveLength(1));

    expect(syncEndpointProviders()).toEqual(['local']);

    expect(getProvider('local')).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('removes the provider of an endpoint that was deleted', () => {
    saveEndpoints([local]);
    syncEndpointProviders();

    saveEndpoints([]);

    expect(syncEndpointProviders()).toEqual([]);
    expect(getProvider('local')).toBeUndefined();
  });

  it('replaces the provider when the base URL changed', () => {
    saveEndpoints([local]);
    syncEndpointProviders();
    const first = getProvider('local');

    saveEndpoints([{ ...local, baseUrl: 'http://localhost:8000/v1' }]);
    syncEndpointProviders();

    const second = getProvider('local') as OpenAICompatibleProvider;
    expect(second).not.toBe(first);
    expect(second.baseUrl).toBe('http://localhost:8000/v1');
  });

  it('leaves built-in providers alone', () => {
    const before = BUILT_IN.map((name) => getProvider(name));

    syncEndpointProviders();

    BUILT_IN.forEach((name, i) => {
      expect(getProvider(name)).toBeDefined();
      expect(getProvider(name)).toBe(before[i]);
    });
  });

  it('ignores a stored endpoint with the name of a built-in provider', () => {
    const openai = getProvider('openai');
    localStorage.setItem('endpoints', JSON.stringify([{ ...local, name: 'openai' }]));

    expect(syncEndpointProviders()).toEqual([]);
    expect(getProvider('openai')).toBe(openai);
  });

  it('does not replace a provider that is not an endpoint', () => {
    const fake = { name: 'local', models: [] } as unknown as ModelProvider;
    registerProvider(fake);
    saveEndpoints([local]);

    expect(syncEndpointProviders()).toEqual([]);
    expect(getProvider('local')).toBe(fake);

    saveEndpoints([]);
    syncEndpointProviders();
    expect(getProvider('local')).toBe(fake);
  });

  it('survives a server that cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const consoles = (['log', 'warn', 'error'] as const).map((method) => vi.spyOn(console, method));
    try {
      saveEndpoints([local]);

      expect(syncEndpointProviders()).toEqual(['local']);
      // Long enough for the failed request to settle and be reported
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(fetchMock).toHaveBeenCalled();
      expect(unhandled).not.toHaveBeenCalled();
      for (const spy of consoles) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of consoles) spy.mockRestore();
      process.off('unhandledRejection', unhandled);
    }
  });

  it('registers nothing on the server', () => {
    saveEndpoints([local]);
    vi.stubGlobal('window', undefined);

    expect(syncEndpointProviders()).toEqual([]);
    expect(getProvider('local')).toBeUndefined();
  });
});

describe('importing the provider index', () => {
  const storageEvent = (key: string | null) => Object.assign(new Event('storage'), { key });

  /** The index, imported again in a page, and that page's window */
  const importInPage = async () => {
    const page = new EventTarget();
    vi.stubGlobal('window', page);
    vi.resetModules();
    const index = await import('@/lib/providers');
    const baseUrl = () => (index.getProvider('local') as OpenAICompatibleProvider | undefined)?.baseUrl;
    return { page, index, baseUrl };
  };

  it('follows an endpoint that another tab moves or removes', async () => {
    saveEndpoints([local]);
    const { page, baseUrl } = await importInPage();
    expect(baseUrl()).toBe(local.baseUrl);

    saveEndpoints([{ ...local, baseUrl: 'http://localhost:8000/v1' }]);
    page.dispatchEvent(storageEvent('theme'));
    expect(baseUrl()).toBe(local.baseUrl);
    page.dispatchEvent(storageEvent('endpoints'));
    expect(baseUrl()).toBe('http://localhost:8000/v1');

    saveEndpoints([]);
    page.dispatchEvent(storageEvent(null));
    expect(baseUrl()).toBeUndefined();
  });

  it('also looks at the list when a key changes, so a new key never goes to an old URL', async () => {
    saveEndpoints([local]);
    const { page, baseUrl } = await importInPage();

    saveEndpoints([{ ...local, baseUrl: 'http://localhost:8000/v1' }]);
    page.dispatchEvent(storageEvent('apiKey_local'));

    expect(baseUrl()).toBe('http://localhost:8000/v1');
    saveEndpoints([]);
    page.dispatchEvent(storageEvent('endpoints'));
  });

  it('registers the stored endpoints in a browser', async () => {
    saveEndpoints([local]);

    const { index } = await importInPage();

    expect(index.getProvider('local')).toBeDefined();
    saveEndpoints([]);
    index.syncEndpointProviders();
  });
});
