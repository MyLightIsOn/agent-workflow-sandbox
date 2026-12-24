import { describe, it, expect } from 'vitest';
import {
  cardProblems, cardsFromEndpoints, connectedMessage, defaultModelOptions, endpointsToSave, newCard,
  preferenceToSave, shownPreference, type EndpointCard,
} from '@/lib/settings/endpoint-form';

const card = (fields: Partial<EndpointCard>): EndpointCard => ({
  ...newCard(), name: 'local', baseUrl: 'http://localhost:1234/v1', ...fields,
});

describe('cards', () => {
  it('starts a new card empty and unsaved', () => {
    expect(newCard()).toMatchObject({ saved: false, name: '', baseUrl: '', apiKey: '', defaultModel: '' });
    expect(newCard().id).not.toBe(newCard().id);
  });

  it('fills a card from a stored endpoint and its key', () => {
    const cards = cardsFromEndpoints(
      [{ name: 'local', baseUrl: 'http://a/v1' }, { name: 'router', baseUrl: 'http://b/v1', defaultModel: 'm/x' }],
      (name) => (name === 'router' ? 'k' : ''),
    );
    expect(cards).toMatchObject([
      { saved: true, name: 'local', baseUrl: 'http://a/v1', apiKey: '', defaultModel: '' },
      { saved: true, name: 'router', baseUrl: 'http://b/v1', apiKey: 'k', defaultModel: 'm/x' },
    ]);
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
    const saved = card({ saved: true });
    const added = card({});
    expect(cardProblems(added, [saved, added]).name).toEqual(expect.any(String));
    expect(cardProblems(saved, [saved, added]).name).toBeNull();
  });
});

describe('endpointsToSave', () => {
  it('normalizes the cards and leaves the key out', () => {
    expect(endpointsToSave([
      card({ baseUrl: ' http://localhost:1234/v1/ ', apiKey: 'secret', defaultModel: ' ' }),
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
    const options = defaultModelOptions([withModel, card({ name: 'plain' })]);
    expect(options.map((o) => o.value)).toEqual(['openai', 'anthropic', 'google', 'local']);
    expect(options[0].label).toMatch(/^OpenAI: ./);
    expect(options[3].label).toBe('local: meta/llama');
  });

  it('does not offer a card whose name cannot be used', () => {
    const cards = [card({ name: '', defaultModel: 'm' }), card({ name: 'openai', defaultModel: 'm' })];
    expect(defaultModelOptions(cards)).toHaveLength(3);
  });

  it.each(['openai', 'local'])('shows the stored preference %s', (stored) =>
    expect(shownPreference(stored, [withModel])).toBe(stored));

  it.each([null, 'gone', 'plain'])('shows Automatic for the stored preference %s', (stored) =>
    expect(shownPreference(stored, [withModel, card({ name: 'plain' })])).toBe(''));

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
