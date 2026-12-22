import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PROVIDER_ORDER, defaultModelFor, isListedModel, resolveDefaultModel,
  type HostedProvider,
} from '@/lib/providers/default-model';
import { allModels } from '@/lib/providers/pricing';
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in';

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
    expect(resolveDefaultModel(keys('anthropic'))).toBe('anthropic/claude-haiku-4-5-20251001');
    expect(resolveDefaultModel(keys('google'))).toBe('google/gemini-2.5-flash');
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

  it('knows which models are listed', () => {
    expect(isListedModel('openai/gpt-6-luna')).toBe(true);
    expect(isListedModel('openai/gpt-4o-mini')).toBe(false);
    expect(isListedModel('ollama/anything-local')).toBe(true);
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
      for (const model of modelsIn(workflow)) expect(isListedModel(model), `${template.name}: ${model}`).toBe(true);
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
