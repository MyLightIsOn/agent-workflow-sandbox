import { describe, it, expect, vi } from 'vitest';
import type { ModelConfig, ModelProvider } from '@/lib/providers/base';
import { registerProvider } from '@/lib/providers/registry';
import { findModelConfig, hasFixedTemperature, hasKnownPrice, needsApiKey, unknownProviderMessage } from '@/lib/providers/model-lookup';

const model = (provider: string, id: string): ModelConfig =>
  ({ id, displayName: id, provider, contextWindow: 1000, inputPricePerMillion: 1, outputPricePerMillion: 2 });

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

registerProvider(fake('listed-p', { models: [model('listed-p', 'a')] }));
registerProvider(fake('free-p', { pricing: 'free', requiresApiKey: false }));
registerProvider(fake('unknown-p', { pricing: 'unknown', models: [model('unknown-p', 'b')] }));

describe('hasKnownPrice', () => {
  it('knows the price of a listed model, and of any model of a free provider', () => {
    expect(hasKnownPrice('listed-p/a')).toBe(true);
    expect(hasKnownPrice('listed-p/not-listed')).toBe(false);
    expect(hasKnownPrice('free-p/anything')).toBe(true);
  });

  it('has no price for an unpriced provider, an unknown one or a malformed string', () => {
    expect(hasKnownPrice('unknown-p/b')).toBe(false);
    expect(hasKnownPrice('nobody/x')).toBe(false);
    expect(hasKnownPrice('no-slash')).toBe(false);
  });
});

describe('hasFixedTemperature', () => {
  registerProvider(fake('fixed-p', { models: [{ ...model('fixed-p', 'same-id'), fixedTemperature: true }] }));
  registerProvider(fake('proxy-p', { models: [model('proxy-p', 'same-id')] }));

  it('goes by the provider, not by the model ID alone', () => {
    expect(hasFixedTemperature('fixed-p/same-id')).toBe(true);
    expect(hasFixedTemperature('proxy-p/same-id')).toBe(false);
    expect(hasFixedTemperature('fixed-p/not-listed')).toBe(false);
    expect(hasFixedTemperature('same-id')).toBe(false);
  });
});

describe('needsApiKey', () => {
  it('is true unless the provider says otherwise, and false for an unknown one', () => {
    expect(needsApiKey('listed-p')).toBe(true);
    expect(needsApiKey('free-p')).toBe(false);
    expect(needsApiKey('nobody')).toBe(false);
  });

  it('is false for Ollama, whose models are free', async () => {
    // Importing the provider asks a local Ollama what it runs
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ models: [] }) }));
    try {
      await import('@/lib/providers/ollama');
      expect(needsApiKey('ollama')).toBe(false);
      expect(hasKnownPrice('ollama/anything')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('findModelConfig', () => {
  it('finds a listed model whatever the provider\'s pricing', () => {
    expect(findModelConfig('unknown-p/b')?.id).toBe('b');
    expect(findModelConfig('listed-p/not-listed')).toBeUndefined();
    expect(findModelConfig('no-slash')).toBeUndefined();
  });
});

describe('unknownProviderMessage', () => {
  it('names the provider and says where to add it', () => {
    expect(unknownProviderMessage('x')).toBe('No provider called `x`. Add it as an endpoint in Settings.');
  });
});
