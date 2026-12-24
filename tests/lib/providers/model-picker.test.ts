import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { ModelConfig, ModelProvider } from '@/lib/providers/base';
import { registerProvider, unregisterProvider } from '@/lib/providers/registry';
import {
  draftAction, matchingSuggestions, modelLabel, modelNote, modelSuggestions, modelToCommit,
} from '@/lib/providers/model-picker';

const model = (provider: string, id: string, displayName: string): ModelConfig =>
  ({ id, displayName, provider, contextWindow: 1000, inputPricePerMillion: 1, outputPricePerMillion: 2 });

const fake = (name: string, extra: Partial<ModelProvider> = {}): ModelProvider => ({
  name,
  models: [],
  supportsStreaming: false,
  async complete() { throw new Error('not called'); },
  stream() { throw new Error('not called'); },
  async validateApiKey() { return true; },
  calculateCost: () => 0,
  ...extra,
});

const FAKES = [
  fake('hosted', { models: [model('hosted', 'big-1', 'Big One'), model('hosted', 'small-1', 'Small One')] }),
  fake('local', {
    requiresApiKey: false,
    pricing: 'unknown',
    models: [model('local', 'meta/llama', 'Llama Display'), model('local', 'qwen', 'Qwen Display')],
  }),
  fake('gratis', { requiresApiKey: false, pricing: 'free' }),
];

beforeAll(() => FAKES.forEach(registerProvider));
afterAll(() => FAKES.forEach((p) => unregisterProvider(p.name)));

const withKey = () => true;
const noKey = () => false;
const UNPRICED = { kind: 'info', text: 'No price is known for this model, so its cost shows as $0.' };

describe('modelNote', () => {
  it('asks for the provider/model-id form before anything else', () => {
    for (const malformed of ['gpt-4o', 'hosted/', '/big-1', '']) {
      expect(modelNote(malformed, noKey)).toEqual({ kind: 'warning', text: 'Write the model as provider/model-id.' });
    }
  });

  it('names a provider that does not exist', () => {
    expect(modelNote('gone/x', noKey)).toEqual({
      kind: 'warning',
      text: 'No provider called `gone`. Add it as an endpoint in Settings.',
    });
  });

  it('reports a missing key before a missing price', () => {
    const missing = { kind: 'info', text: 'No API key for hosted. Add one in Settings to run it live.' };
    expect(modelNote('hosted/big-1', noKey)).toEqual(missing);
    expect(modelNote('hosted/big-1', noKey, { live: false })).toEqual(missing);
    expect(modelNote('hosted/not-listed', noKey)).toEqual(missing);
  });

  it('warns that a live call will fail without a key', () => {
    const failing = { kind: 'warning', text: 'No API key for hosted. This will fail until one is added in Settings.' };
    expect(modelNote('hosted/big-1', noKey, { live: true })).toEqual(failing);
    expect(modelNote('hosted/not-listed', noKey, { live: true })).toEqual(failing);
    expect(modelNote('hosted/big-1', withKey, { live: true })).toBeNull();
    expect(modelNote('local/qwen', noKey, { live: true })).toEqual(UNPRICED);
  });

  it('asks about the key of the model\'s own provider', () => {
    expect(modelNote('hosted/big-1', (provider) => provider === 'hosted')).toBeNull();
    expect(modelNote('hosted/big-1', (provider) => provider !== 'hosted')?.text).toContain('No API key for hosted.');
  });

  it('says when no price is known, and never asks for a key that is not needed', () => {
    expect(modelNote('hosted/not-listed', withKey)).toEqual(UNPRICED);
    expect(modelNote('local/qwen', noKey)).toEqual(UNPRICED);
  });

  it('has nothing to say about a priced or free model', () => {
    expect(modelNote('hosted/big-1', withKey)).toBeNull();
    expect(modelNote('gratis/anything', noKey)).toBeNull();
  });
});

describe('modelSuggestions', () => {
  it('groups the listed models by provider and leaves out a provider with none', () => {
    expect(modelSuggestions()).toEqual([
      {
        provider: 'hosted',
        models: [{ value: 'hosted/big-1', label: 'Big One' }, { value: 'hosted/small-1', label: 'Small One' }],
      },
      {
        provider: 'local',
        models: [{ value: 'local/meta/llama', label: 'Llama Display' }, { value: 'local/qwen', label: 'Qwen Display' }],
      },
    ]);
  });

  it('gives one provider\'s models, labelled by ID', () => {
    expect(modelSuggestions('local')).toEqual([
      {
        provider: 'local',
        models: [{ value: 'local/meta/llama', label: 'meta/llama' }, { value: 'local/qwen', label: 'qwen' }],
      },
    ]);
  });

  it('is empty for a provider that is not registered', () => {
    expect(modelSuggestions('unsaved')).toEqual([]);
  });
});

describe('matchingSuggestions', () => {
  const values = (query: string, onlyProvider?: string) =>
    matchingSuggestions(query, onlyProvider).flatMap((g) => g.models.map((m) => m.value));

  it('matches the model string or the display name, whatever the case', () => {
    expect(values('BIG-1')).toEqual(['hosted/big-1']);
    expect(values('small one')).toEqual(['hosted/small-1']);
    expect(values(' local/ ')).toEqual(['local/meta/llama', 'local/qwen']);
  });

  it('drops groups with no match, and gives everything for an empty query', () => {
    expect(matchingSuggestions('qwen').map((g) => g.provider)).toEqual(['local']);
    expect(matchingSuggestions('nothing-like-it')).toEqual([]);
    expect(matchingSuggestions('')).toEqual(modelSuggestions());
  });

  it('gives and matches bare IDs when limited to one provider', () => {
    expect(values('', 'local')).toEqual(['meta/llama', 'qwen']);
    expect(values('llama', 'local')).toEqual(['meta/llama']);
    // The provider name is not part of what is typed there
    expect(values('local', 'local')).toEqual([]);
  });
});

describe('modelToCommit', () => {
  it('trims what was typed', () => {
    expect(modelToCommit(' hosted/new ', 'hosted/big-1')).toBe('hosted/new');
  });

  it('commits nothing when the model is unchanged', () => {
    expect(modelToCommit('hosted/big-1 ', 'hosted/big-1')).toBeNull();
    expect(modelToCommit('', '', 'local')).toBeNull();
  });

  it('takes an empty field as a value only where it means "none"', () => {
    expect(modelToCommit('  ', 'hosted/big-1')).toBeNull();
    expect(modelToCommit('  ', 'qwen', 'local')).toBe('');
  });

  it('commits a malformed string: the note says what is wrong with it', () => {
    expect(modelToCommit('gpt-4o', 'hosted/big-1')).toBe('gpt-4o');
  });
});

describe('modelLabel', () => {
  it('is the display name, else the ID, else the string itself', () => {
    expect(modelLabel('hosted/big-1')).toBe('Big One');
    expect(modelLabel('local/vendor/m')).toBe('vendor/m');
    expect(modelLabel('no-slash')).toBe('no-slash');
  });
});

describe('draftAction', () => {
  const typed = { text: 'openai/x', committed: false };
  const refused = { text: 'openai', committed: true };
  const idle = { pressing: false, listShown: false };

  it('commits typed text on Enter, and on a blur that no press caused', () => {
    expect(draftAction('enter', typed, idle)).toBe('commit');
    expect(draftAction('blur', typed, idle)).toBe('commit');
  });

  it('waits for the press to end when the blur came from one', () =>
    expect(draftAction('blur', typed, { ...idle, pressing: true })).toBe('commit-after-press'));

  it('commits typed text at once when the field goes away', () =>
    expect(draftAction('unmount', typed, { ...idle, pressing: true })).toBe('commit'));

  it.each(['enter', 'blur', 'unmount'] as const)('has nothing to commit on %s without new text', (event) => {
    expect(draftAction(event, null, { ...idle, pressing: true })).toBe('close');
    expect(draftAction(event, refused, { ...idle, pressing: true })).toBe('close');
  });

  it('drops the text on Escape, and leaves the key alone when there is nothing to drop or close', () => {
    expect(draftAction('escape', typed, idle)).toBe('discard');
    expect(draftAction('escape', refused, idle)).toBe('discard');
    expect(draftAction('escape', null, { ...idle, listShown: true })).toBe('discard');
    expect(draftAction('escape', null, idle)).toBe('ignore');
  });
});
