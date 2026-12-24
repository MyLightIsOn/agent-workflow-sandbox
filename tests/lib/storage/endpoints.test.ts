import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { endpointNameProblem, listEndpoints, normalizeBaseUrl, saveEndpoints, type Endpoint } from '@/lib/storage/endpoints';
import { getApiKey, setApiKey } from '@/lib/storage/api-keys';

// The tests run in Node, which has neither a window nor localStorage
beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('endpointNameProblem', () => {
  it.each(['openrouter', 'lm-studio', 'a', 'v2-local', 'x'.repeat(32)])('accepts the name %s', (n) =>
    expect(endpointNameProblem(n, [])).toBeNull());

  it.each(['', 'OpenRouter', '2fast', 'my server', 'a_b', '-x', 'x'.repeat(33), 'openai', 'anthropic', 'google', 'ollama'])(
    'refuses the name %j', (n) => expect(endpointNameProblem(n, [])).toEqual(expect.any(String)));

  // Provider names are keys of plain-object lookup tables
  it('refuses a name that every object inherits', () =>
    expect(endpointNameProblem('constructor', [])).toEqual(expect.any(String)));

  it('refuses a name another endpoint has', () =>
    expect(endpointNameProblem('local', ['local'])).toEqual(expect.any(String)));
});

describe('normalizeBaseUrl', () => {
  it.each([
    ['https://openrouter.ai/api/v1/', 'https://openrouter.ai/api/v1'],
    ['http://localhost:1234/v1', 'http://localhost:1234/v1'],
    ['  http://localhost:1234/v1  ', 'http://localhost:1234/v1'],
  ])('normalizes %j', (input, out) => expect(normalizeBaseUrl(input)).toBe(out));

  it.each(['', 'localhost:1234', 'ftp://x/v1', 'javascript:alert(1)', 'not a url'])('refuses %j', (u) =>
    expect(normalizeBaseUrl(u)).toBeNull());

  it.each([
    'http://user:secret@host/v1', 'http://user@host/v1', 'http://:secret@host/v1',
    'http://host/v1?x=1', 'http://host/v1?', 'http://host/v1#f', 'http://host/v1#',
  ])('refuses %j, which has more than an address and a path', (u) => expect(normalizeBaseUrl(u)).toBeNull());
});

describe('endpoint list', () => {
  const local: Endpoint = { name: 'local', baseUrl: 'http://localhost:1234/v1' };
  const router: Endpoint = { name: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'meta/llama' };

  it('is empty before anything is saved', () => expect(listEndpoints()).toEqual([]));

  it('round-trips a list, default model included', () => {
    saveEndpoints([local, router]);
    expect(listEndpoints()).toStrictEqual([local, router]);
  });

  it('stores an empty or blank default model as absent', () => {
    saveEndpoints([{ ...local, defaultModel: '' }, { ...router, defaultModel: '   ' }]);
    expect(JSON.parse(localStorage.getItem('endpoints')!)).toStrictEqual([
      local,
      { name: router.name, baseUrl: router.baseUrl },
    ]);
  });

  it('removes the key of an endpoint that was dropped', () => {
    saveEndpoints([local]);
    setApiKey('local', 'k');
    saveEndpoints([]);
    expect(localStorage.getItem('apiKey_local')).toBeNull();
  });

  it('keeps the key of an endpoint that stays', () => {
    saveEndpoints([local, router]);
    setApiKey('local', 'k');
    saveEndpoints([local]);
    expect(getApiKey('local')).toBe('k');
  });

  it('removes the key of a dropped entry whose URL was not valid', () => {
    localStorage.setItem('endpoints', JSON.stringify([{ name: 'local', baseUrl: 'nope' }, { name: 'no-url' }]));
    setApiKey('local', 'k');
    setApiKey('no-url', 'k');
    saveEndpoints([router]);
    expect(localStorage.getItem('apiKey_local')).toBeNull();
    expect(localStorage.getItem('apiKey_no-url')).toBeNull();
  });

  it('never removes the key of a built-in provider', () => {
    localStorage.setItem('endpoints', JSON.stringify([{ name: 'openai', baseUrl: 'http://x/v1' }, { name: 'google' }]));
    setApiKey('openai', 'k');
    setApiKey('google', 'k');
    saveEndpoints([]);
    expect(localStorage.getItem('apiKey_openai')).toBe('k');
    expect(localStorage.getItem('apiKey_google')).toBe('k');
  });

  it.each(['not json', '{}', 'null', '[1, "x", null]'])('saves over corrupt storage %j', (raw) => {
    localStorage.setItem('endpoints', raw);
    saveEndpoints([local]);
    expect(listEndpoints()).toEqual([local]);
  });

  it('normalizes a stored URL when it is read', () => {
    localStorage.setItem('endpoints', JSON.stringify([{ name: 'local', baseUrl: 'http://localhost:1234/v1/' }]));
    expect(listEndpoints()).toEqual([local]);
  });

  it('never writes a key into the list', () => {
    setApiKey('local', 'secret-key');
    saveEndpoints([{ ...local, apiKey: 'secret-key' } as Endpoint]);
    const raw = localStorage.getItem('endpoints')!;
    expect(raw).not.toContain('apiKey');
    expect(raw).not.toContain('secret-key');
  });

  it.each(['not json', '{}', 'null', '[1, "x", null]'])('returns [] for corrupt storage %j', (raw) => {
    localStorage.setItem('endpoints', raw);
    expect(listEndpoints()).toEqual([]);
  });

  it('keeps the valid entries of a partly corrupt list', () => {
    localStorage.setItem('endpoints', JSON.stringify([
      { name: 'ok', baseUrl: 'http://localhost:1/v1' },
      { name: 'OpenAI', baseUrl: 'http://x' }, { name: 'bad-url', baseUrl: 'nope' }, { name: 'ok', baseUrl: 'http://dup/v1' },
      { name: 5, baseUrl: 'http://x' }, { name: 'no-url' },
    ]));
    expect(listEndpoints()).toEqual([{ name: 'ok', baseUrl: 'http://localhost:1/v1' }]);
  });

  it('returns [] when storage cannot be read', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); } });
    expect(listEndpoints()).toEqual([]);
  });

  it('is empty on the server', () => {
    saveEndpoints([local]);
    vi.stubGlobal('window', undefined);
    expect(listEndpoints()).toEqual([]);
  });

  it('is empty in the demo', () => {
    saveEndpoints([local]);
    vi.stubEnv('NEXT_PUBLIC_DEMO', '1');
    expect(listEndpoints()).toEqual([]);
  });
});
