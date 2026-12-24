import { describe, it, expect } from 'vitest';
import {
  applicableKey, cardProblems, cardsFromEndpoints, connectedMessage, defaultModelHint, defaultModelOptions,
  endpointsToSave,
  keyNote, newCard, preferenceToSave, shownPreference, suggestionProvider, withKey, type EndpointCard,
} from '@/lib/settings/endpoint-form';

const card = (fields: Partial<EndpointCard>): EndpointCard => ({
  ...newCard(), name: 'local', baseUrl: 'http://localhost:1234/v1', ...fields,
});

describe('cards', () => {
  it('starts a new card empty and unsaved', () => {
    expect(newCard()).toMatchObject({ storedBaseUrl: null, name: '', baseUrl: '', defaultModel: '' });
    expect(applicableKey(newCard())).toBe('');
    expect(newCard().id).not.toBe(newCard().id);
  });

  it('fills a card from a stored endpoint and its key', () => {
    const cards = cardsFromEndpoints(
      [{ name: 'local', baseUrl: 'http://a/v1' }, { name: 'router', baseUrl: 'http://b/v1', defaultModel: 'm/x' }],
      (name) => (name === 'router' ? 'k' : ''),
    );
    expect(cards).toMatchObject([
      { storedBaseUrl: 'http://a/v1', name: 'local', baseUrl: 'http://a/v1', defaultModel: '' },
      { storedBaseUrl: 'http://b/v1', name: 'router', baseUrl: 'http://b/v1', defaultModel: 'm/x' },
    ]);
    expect(cards.map(applicableKey)).toEqual(['', 'k']);
  });
});

describe('cardProblems', () => {
  it('finds none in a valid card', () => {
    const valid = card({});
    expect(cardProblems(valid, [valid, card({ name: 'other' })])).toEqual({ name: null, baseUrl: null });
  });

  it('reports each field on its own', () => {
    const badName = card({ name: 'OpenAI' });
    expect(cardProblems(badName, [badName])).toEqual({ name: expect.any(String), baseUrl: null });
    const badUrl = card({ baseUrl: 'localhost:1234' });
    expect(cardProblems(badUrl, [badUrl])).toEqual({ name: null, baseUrl: 'Enter an http or https URL.' });
  });

  it('puts a duplicate name on the new card, not on the saved one, whose name is fixed', () => {
    const saved = card({ storedBaseUrl: 'http://localhost:1234/v1' });
    const added = card({});
    expect(cardProblems(added, [saved, added]).name).toEqual(expect.any(String));
    expect(cardProblems(saved, [saved, added]).name).toBeNull();
  });
});

describe('which key applies to a card', () => {
  const A = 'http://localhost:1234/v1';
  const B = 'https://other.example/v1';
  const [stored] = cardsFromEndpoints([{ name: 'local', baseUrl: A }], () => 'key-a');
  const at = (c: EndpointCard, baseUrl: string): EndpointCard => ({ ...c, baseUrl });

  it.each([A, `${A}/`, 'http://localhost:1234', 'http://LOCALHOST:1234/api/v1'])(
    'keeps the stored key on the same server: %s', (url) => {
      expect(applicableKey(at(stored, url))).toBe('key-a');
      expect(keyNote(at(stored, url))).toBeNull();
    });

  it.each([B, 'https://localhost:1234/v1', 'http://localhost:12345/v1', 'http://localhost/v1', 'http://', ''])(
    'does not apply the stored key to another server: %j', (url) => {
      expect(applicableKey(at(stored, url))).toBe('');
      expect(keyNote(at(stored, url))).toBe(
        'The saved key was for http://localhost:1234. Enter the key for this server, or leave it empty if it needs none.');
    });

  it('brings the stored key back with its server', () =>
    expect(applicableKey(at(at(stored, B), A))).toBe('key-a'));

  it('applies a key typed for the new server, and keeps it when the old address returns', () => {
    const typed = withKey(at(stored, B), 'key-b');
    expect(applicableKey(typed)).toBe('key-b');
    expect(keyNote(typed)).toBeNull();
    expect(applicableKey(at(typed, A))).toBe('key-b');
  });

  it('counts a key that was typed and emptied again as not typed', () => {
    const emptied = withKey(withKey(at(stored, B), 'x'), '');
    expect(applicableKey(emptied)).toBe('');
    expect(keyNote(emptied)).not.toBeNull();
    expect(applicableKey(at(emptied, A))).toBe('key-a');
  });

  it('does not carry a key typed for the stored server to another', () => {
    const edited = withKey(stored, 'key-a2');
    expect(applicableKey(edited)).toBe('key-a2');
    expect(applicableKey(at(edited, B))).toBe('');
  });

  it('lets the key be emptied on the stored server, also after one was typed for another', () => {
    expect(applicableKey(withKey(stored, ''))).toBe('');
    expect(applicableKey(withKey(at(withKey(at(stored, B), 'key-b'), A), ''))).toBe('');
  });

  it('says nothing when there was no key', () => {
    const [keyless] = cardsFromEndpoints([{ name: 'local', baseUrl: A }], () => '');
    expect(keyNote(at(keyless, B))).toBeNull();
  });

  it('keeps the key of a new card whatever its URL', () => {
    const typed = withKey(card({ baseUrl: '' }), 'k');
    expect(applicableKey(at(typed, A))).toBe('k');
    expect(applicableKey(at(typed, B))).toBe('k');
    expect(keyNote(at(newCard(), B))).toBeNull();
  });
});

describe('suggestionProvider', () => {
  const [stored] = cardsFromEndpoints([{ name: 'local', baseUrl: 'http://a/v1' }], () => '');

  it('is the endpoint while its URL is the stored one', () => {
    expect(suggestionProvider(stored)).toBe('local');
    expect(suggestionProvider({ ...stored, baseUrl: 'http://a/v1/' })).toBe('local');
  });

  it('is empty for a changed URL and for a new card', () => {
    expect(suggestionProvider({ ...stored, baseUrl: 'http://a/v2' })).toBe('');
    expect(suggestionProvider(card({}))).toBe('');
  });
});

describe('endpointsToSave', () => {
  it('normalizes the cards and leaves the key out', () => {
    expect(endpointsToSave([
      withKey(card({ baseUrl: ' http://localhost:1234/v1/ ', defaultModel: ' ' }), 'secret'),
      card({ name: 'router', defaultModel: ' meta/llama ' }),
    ])).toStrictEqual([
      { name: 'local', baseUrl: 'http://localhost:1234/v1' },
      { name: 'router', baseUrl: 'http://localhost:1234/v1', defaultModel: 'meta/llama' },
    ]);
  });

  it('is null while any card is invalid', () => {
    expect(endpointsToSave([card({}), newCard()])).toBeNull();
    expect(endpointsToSave([card({}), card({})])).toBeNull();
  });

  it('is an empty list, not null, when every card was removed', () => expect(endpointsToSave([])).toEqual([]));
});

describe('the default-model select', () => {
  const withModel = card({ defaultModel: 'meta/llama' });

  it('offers the hosted providers, then each card with a default model', () => {
    const options = defaultModelOptions(null, null, [withModel, card({ name: 'plain' })]);
    expect(options.map((o) => o.value)).toEqual(['openai', 'anthropic', 'google', 'local']);
    expect(options[0].label).toMatch(/^OpenAI: ./);
    expect(options[3].label).toBe('local: meta/llama');
  });

  it('does not offer a card whose name cannot be used', () => {
    const cards = [card({ name: '', defaultModel: 'm' }), card({ name: 'openai', defaultModel: 'm' })];
    expect(defaultModelOptions(null, null, cards)).toHaveLength(3);
  });

  it.each(['openai', 'local'])('shows the stored preference %s', (stored) =>
    expect(shownPreference(stored, null, [withModel])).toBe(stored));

  it('shows Automatic when nothing is stored', () => {
    expect(shownPreference(null, null, [withModel])).toBe('');
    expect(defaultModelOptions(null, null, [withModel])).toHaveLength(4);
  });

  it.each([
    ['gone', 'gone: endpoint not available'],
    ['plain', 'plain: endpoint has no default model'],
  ])('shows the stored preference %s, which is not usable, as an option of its own', (stored, label) => {
    const cards = [withModel, card({ name: 'plain' })];
    expect(shownPreference(stored, null, cards)).toBe(stored);
    const options = defaultModelOptions(stored, null, cards);
    expect(options).toHaveLength(5);
    expect(options.at(-1)).toEqual({ value: stored, label });
  });

  it('shows a stored endpoint once, whether or not it can be used', () => {
    expect(defaultModelOptions('local', null, [withModel]).filter((o) => o.value === 'local')).toEqual([
      { value: 'local', label: 'local: meta/llama' },
    ]);
  });

  it('drops the unusable option once the user has chosen another', () => {
    expect(shownPreference('gone', '', [])).toBe('');
    expect(defaultModelOptions('gone', '', [])).toHaveLength(3);
    expect(defaultModelOptions('gone', 'google', [])).toHaveLength(3);
  });

  it('always has an option for what it shows', () => {
    for (const stored of [null, 'openai', 'local', 'gone']) {
      for (const picked of [null, '', 'google', 'local']) {
        for (const cards of [[], [withModel]]) {
          const values = ['', ...defaultModelOptions(stored, picked, cards).map((o) => o.value)];
          expect(values).toContain(shownPreference(stored, picked, cards));
        }
      }
    }
  });

  it('leaves the stored preference while the select is untouched', () => {
    expect(preferenceToSave('gone', null, [])).toBe('gone');
    expect(preferenceToSave('local', null, [withModel])).toBe('local');
    expect(preferenceToSave(null, null, [])).toBeNull();
  });

  it('saves what the user picked, and clears it for Automatic', () => {
    expect(preferenceToSave('gone', 'google', [])).toBe('google');
    expect(preferenceToSave(null, 'local', [withModel])).toBe('local');
    expect(preferenceToSave('gone', '', [])).toBeNull();
  });

  it('saves Automatic, as shown, when the endpoint the user picked was then removed', () =>
    expect(preferenceToSave('openai', 'local', [])).toBeNull());
});

describe('connectedMessage', () => {
  it.each([[0, 'Connected: 0 models'], [1, 'Connected: 1 model'], [2, 'Connected: 2 models']])(
    'counts %i', (count, message) => expect(connectedMessage(count)).toBe(message));
});

describe('defaultModelHint', () => {
  it('speaks up when the model ID starts with the endpoint\'s name', () =>
    expect(defaultModelHint(card({ defaultModel: ' local/tiny-chat ' }))).toBe(
      'Agents will use local/local/tiny-chat. Leave out "local/" unless the server\'s own model ID starts with it.'));

  it.each([['local', ''], ['local', 'tiny-chat'], ['local', 'vendor/local/x'], ['', '/x']])(
    'says nothing for endpoint %j and model %j', (name, defaultModel) =>
      expect(defaultModelHint(card({ name, defaultModel }))).toBeNull());
});
