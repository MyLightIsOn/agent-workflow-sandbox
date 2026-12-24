import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DEFAULT_PROVIDER_ORDER, defaultModelFor, getDefaultModel, getPreferredProvider, resolveDefaultModel,
  setPreferredProvider, type HostedProvider,
} from '@/lib/providers/default-model';
import { findModelConfig } from '@/lib/providers/model-lookup';
import '@/lib/providers/openai';
import { saveEndpoints } from '@/lib/storage/endpoints';
import { allModels } from '@/lib/providers/pricing';
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in';

// The keys in the environment are read when the module loads, so they are emptied before it
// does: a contributor may have real ones exported
vi.hoisted(() => {
  for (const provider of ['OPENAI', 'ANTHROPIC', 'GOOGLE']) vi.stubEnv(`NEXT_PUBLIC_${provider}_API_KEY`, '');
});

const keys = (...providers: HostedProvider[]) => (p: HostedProvider) => providers.includes(p);

describe('default model', () => {
  it('every hosted provider marks exactly one default model', () => {
    for (const provider of DEFAULT_PROVIDER_ORDER) {
      const defaults = allModels.filter(m => m.provider === provider && m.isDefault);
      expect(defaults, provider).toHaveLength(1);
      expect(defaultModelFor(provider)).toBe(`${provider}/${defaults[0].id}`);
    }
  });

  it('uses the provider the user has a key for', () => {
    expect(resolveDefaultModel(keys('anthropic'))).toBe('anthropic/claude-haiku-5-5');
    expect(resolveDefaultModel(keys('google'))).toBe('google/gemini-3.5-flash-lite');
  });

  it('takes the first provider in the fixed order when there are several keys', () => {
    expect(resolveDefaultModel(keys('google', 'anthropic'))).toBe(defaultModelFor('anthropic'));
    expect(resolveDefaultModel(keys('openai', 'anthropic', 'google'))).toBe(defaultModelFor('openai'));
  });

  it('prefers the provider chosen in Settings, but only if it has a key', () => {
    expect(resolveDefaultModel(keys('openai', 'google'), 'google')).toBe(defaultModelFor('google'));
    expect(resolveDefaultModel(keys('openai'), 'google')).toBe(defaultModelFor('openai'));
  });

  it('still names a model when there are no keys', () => {
    expect(resolveDefaultModel(keys())).toBe(defaultModelFor('openai'));
    expect(resolveDefaultModel(keys(), 'anthropic')).toBe(defaultModelFor('anthropic'));
  });
});

describe('default model from an endpoint', () => {
  const none = () => false;
  const local = { name: 'local', baseUrl: 'http://l/v1', defaultModel: 'vendor/m' };

  it('uses the preferred endpoint, even when a hosted provider has a key', () => {
    expect(resolveDefaultModel(none, 'local', [local])).toBe('local/vendor/m');
    expect(resolveDefaultModel(keys('openai'), 'local', [local])).toBe('local/vendor/m');
  });

  it('puts a hosted provider with a key before an endpoint that was not chosen', () => {
    expect(resolveDefaultModel(keys('anthropic'), null, [local])).toBe(defaultModelFor('anthropic'));
  });

  it('takes the first endpoint with a default model when there are no keys', () => {
    expect(resolveDefaultModel(none, null, [local])).toBe('local/vendor/m');
    expect(resolveDefaultModel(none, null, [{ name: 'first', baseUrl: 'http://f/v1' }, local])).toBe('local/vendor/m');
    expect(resolveDefaultModel(none, null, [local, { ...local, name: 'second' }])).toBe('local/vendor/m');
  });

  it('ignores a preference for an endpoint that is gone or has no default model', () => {
    expect(resolveDefaultModel(none, 'gone', [])).toBe(defaultModelFor('openai'));
    expect(resolveDefaultModel(none, 'local', [{ ...local, defaultModel: undefined }])).toBe(defaultModelFor('openai'));
  });

  it('keeps a hosted preference without a key as the label when nothing else is usable', () => {
    expect(resolveDefaultModel(none, 'google', [])).toBe(defaultModelFor('google'));
  });
});

describe('default model in this browser', () => {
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
    vi.unstubAllGlobals();
  });

  it('reads the stored endpoints', () => {
    saveEndpoints([{ name: 'local', baseUrl: 'http://l/v1', defaultModel: 'vendor/m' }]);
    expect(getDefaultModel()).toBe('local/vendor/m');
  });

  it('keeps a preference for an endpoint that is gone', () => {
    setPreferredProvider('gone');
    expect(getPreferredProvider()).toBe('gone');
    setPreferredProvider(null);
    expect(getPreferredProvider()).toBeNull();
  });
});

describe('built-in templates and the default model', () => {
  const modelsIn = (workflow: ReturnType<(typeof BUILT_IN_TEMPLATES)[number]['buildWorkflow']>) =>
    workflow.nodes.flatMap(n => {
      const data = n.data as { model?: string; judgeModel?: string };
      return [n.type === 'agent' ? data.model : undefined, data.judgeModel].filter((m): m is string => !!m);
    });

  it('every agent and LLM judge uses the model the template is built with', () => {
    for (const template of BUILT_IN_TEMPLATES) {
      const models = modelsIn(template.buildWorkflow('anthropic/claude-haiku-4-5-20251001'));
      expect(new Set(models), template.name).toEqual(new Set(['anthropic/claude-haiku-4-5-20251001']));
    }
  });

  it('falls back to a listed model, and agents start in mock mode', () => {
    for (const template of BUILT_IN_TEMPLATES) {
      const workflow = template.buildWorkflow();
      for (const model of modelsIn(workflow)) expect(findModelConfig(model), `${template.name}: ${model}`).toBeDefined();
      for (const n of workflow.nodes.filter(n => n.type === 'agent')) {
        expect((n.data as { mode?: string }).mode, template.name).toBe('mock');
      }
    }
  });
});

describe('OpenAI models', () => {
  it('are all marked as running at a fixed temperature', () => {
    for (const model of allModels.filter(m => m.provider === 'openai')) {
      expect(model.fixedTemperature, model.id).toBe(true);
    }
  });
});
