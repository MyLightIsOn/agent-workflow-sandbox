import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cardsFromEndpoints, newCard, withKey, type EndpointCard } from '@/lib/settings/endpoint-form';
import { saveEndpointCards } from '@/lib/settings/save-endpoints';
import { getProvider } from '@/lib/providers';
import { getApiKey } from '@/lib/storage/api-keys';
import { listEndpoints } from '@/lib/storage/endpoints';

// Importing the providers makes Ollama look for its models at once, so `fetch`
// has to be a stub before the imports run
vi.hoisted(() => vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ models: [] }))));

const fetchMock = vi.fn<typeof fetch>();
const sentKeys = () => fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get('authorization'));

const card = (fields: Partial<EndpointCard> = {}): EndpointCard => ({
  ...newCard(), name: 'local', baseUrl: 'http://localhost:1234/v1', ...fields,
});
/** Long enough for the requests a save starts in the background to be sent and settle */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const storedCards = () => cardsFromEndpoints(listEndpoints(), getApiKey);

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
  fetchMock.mockImplementation(async () =>
    new Response(JSON.stringify({ data: [{ id: 'm' }] }), { headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
  // A request still to be sent would otherwise go out with the real `fetch`
  await settle();
  // Takes every endpoint provider out of the registry again
  saveEndpointCards([]);
  vi.unstubAllGlobals();
});

describe('saveEndpointCards', () => {
  it('stores the endpoint and its key apart, and registers it with that key', async () => {
    expect(saveEndpointCards([withKey(card(), ' secret ')])).toBe(true);

    expect(getApiKey('local')).toBe('secret');
    expect(localStorage.getItem('endpoints')).not.toContain('secret');
    await vi.waitFor(() => expect(getProvider('local')?.models).toHaveLength(1));
    expect(sentKeys()).toEqual(['Bearer secret']);
  });

  it('saves nothing while a card is invalid', () => {
    expect(saveEndpointCards([withKey(card(), 'k'), newCard()])).toBe(false);
    expect(listEndpoints()).toEqual([]);
    expect(getApiKey('local')).toBe('');
  });

  it('forgets an emptied key, and an endpoint that was removed with its key', () => {
    saveEndpointCards([withKey(card(), 'a'), withKey(card({ name: 'other' }), 'b')]);

    saveEndpointCards([withKey(storedCards()[0], '')]);

    expect(localStorage.getItem('apiKey_local')).toBeNull();
    expect(localStorage.getItem('apiKey_other')).toBeNull();
    expect(getProvider('other')).toBeUndefined();
  });

  it('does not give a removed endpoint\'s key to a new card with its name', () => {
    saveEndpointCards([withKey(card(), 'old')]);
    saveEndpointCards([card()]);
    expect(localStorage.getItem('apiKey_local')).toBeNull();
  });

  it('lists the models again when only the key changed', async () => {
    saveEndpointCards([withKey(card(), 'old')]);
    const provider = getProvider('local');
    await settle();

    saveEndpointCards([withKey(storedCards()[0], 'new')]);
    await settle();

    expect(getProvider('local')).toBe(provider);
    expect(sentKeys()).toEqual(['Bearer old', 'Bearer new']);
  });

  it('asks once when the key and the URL changed, and not at all when neither did', async () => {
    saveEndpointCards([withKey(card(), 'old')]);
    await settle();
    fetchMock.mockClear();

    saveEndpointCards(storedCards());
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();

    saveEndpointCards([withKey({ ...storedCards()[0], baseUrl: 'http://localhost:8000/v1' }, 'new')]);
    await settle();
    expect(sentKeys()).toEqual(['Bearer new']);
  });

  it('does not send or keep the key when the endpoint moves to another server', async () => {
    saveEndpointCards([withKey(card(), 'old')]);
    await settle();
    fetchMock.mockClear();

    saveEndpointCards([{ ...storedCards()[0], baseUrl: 'https://other.example/v1' }]);
    await settle();

    expect(localStorage.getItem('apiKey_local')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentKeys()).not.toContain('Bearer old');
  });

  it('never has the old key next to the new address in storage, where another tab could read it', () => {
    saveEndpointCards([withKey(card(), 'old')]);
    const moved = withKey({ ...storedCards()[0], baseUrl: 'https://other.example/v1' }, 'new');

    const { setItem } = localStorage;
    const keysAtListWrite: (string | null)[] = [];
    localStorage.setItem = (key, value) => {
      if (key === 'endpoints') keysAtListWrite.push(localStorage.getItem('apiKey_local'));
      setItem(key, value);
    };
    saveEndpointCards([moved]);

    expect(keysAtListWrite).toEqual([null]);
    expect(getApiKey('local')).toBe('new');
  });

  it('keeps the key when only the path changed', async () => {
    saveEndpointCards([withKey(card({ baseUrl: 'http://localhost:1234' }), 'k')]);
    await settle();

    saveEndpointCards([{ ...storedCards()[0], baseUrl: 'http://localhost:1234/v1' }]);

    expect(getApiKey('local')).toBe('k');
  });

  it('ignores a failed refresh', async () => {
    saveEndpointCards([withKey(card(), 'old')]);
    await settle();
    fetchMock.mockClear();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));
      saveEndpointCards([withKey(storedCards()[0], 'new')]);
      await settle();
      expect(fetchMock).toHaveBeenCalled();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});
