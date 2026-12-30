import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { priceLabel, summarizeLive } from '@/lib/execution/live-summary';
import type { ModelProvider } from '@/lib/providers/base';
import { registerProvider, unregisterProvider } from '@/lib/providers/registry';
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in';
import type { TypedNode } from '@/types';

const node = (id: string, type: string, data: Record<string, unknown>): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);

const allKeys = () => true;
const noKeys = () => false;

const fake = (name: string, extra: Partial<ModelProvider>): ModelProvider => ({
  name,
  models: [],
  supportsStreaming: false,
  async complete() { throw new Error('not called'); },
  stream() { throw new Error('not called'); },
  async validateApiKey() { return true; },
  calculateCost: () => 0,
  ...extra,
});

describe('summarizeLive', () => {
  it('groups agents by model, with the model\'s price', () => {
    const summary = summarizeLive([
      node('a', 'agent', { model: 'anthropic/claude-haiku-4-5-20251001' }),
      node('b', 'agent', { model: 'anthropic/claude-haiku-4-5-20251001' }),
      node('c', 'agent', { model: 'openai/gpt-6-luna' }),
    ], allKeys);

    expect(summary.agentModels).toEqual([
      expect.objectContaining({
        model: 'anthropic/claude-haiku-4-5-20251001', displayName: 'Claude Haiku 4.5', usedBy: ['a', 'b'],
        inputPricePerMillion: 1, outputPricePerMillion: 5, priced: true, providerKnown: true, hasKey: true,
      }),
      expect.objectContaining({ model: 'openai/gpt-6-luna', usedBy: ['c'], inputPricePerMillion: 0.1 }),
    ]);
    expect(summary.missingKeys).toEqual([]);
  });

  it('names a model whose ID contains slashes by the whole ID', () => {
    const summary = summarizeLive([node('a', 'agent', { model: 'ollama/hf.co/org/model' })], allKeys);
    expect(summary.agentModels).toEqual([
      expect.objectContaining({ provider: 'ollama', displayName: 'hf.co/org/model' }),
    ]);
  });

  it('leaves out a malformed model, which is not an unknown provider', () => {
    const summary = summarizeLive([
      node('a', 'agent', { model: 'openai/' }),
      node('b', 'agent', { model: '/gpt' }),
      node('c', 'agent', { model: 'gpt' }),
      node('route', 'router', { strategy: 'llm-judge', judgeModel: 'openai/', routes: [{ condition: {} }] }),
    ], allKeys);
    expect(summary).toMatchObject({ agentModels: [], judgeModels: [], unknownProviders: [], missingKeys: [] });
  });

  it('covers only the nodes being switched', () => {
    const nodes = [
      node('a', 'agent', { model: 'openai/gpt-6-luna' }),
      node('b', 'agent', { model: 'google/gemini-3.5-flash-lite' }),
      node('route', 'router', { strategy: 'llm-judge', judgeModel: 'openai/gpt-6.2-sol', routes: [{ condition: {} }] }),
    ];
    const oneAgent = summarizeLive(nodes, allKeys, ['b']);
    expect(oneAgent.agentModels.map(m => m.model)).toEqual(['google/gemini-3.5-flash-lite']);
    expect(oneAgent.judgeModels).toEqual([]);

    const judgeOnly = summarizeLive(nodes, allKeys, ['route']);
    expect(judgeOnly.agentModels).toEqual([]);
    expect(judgeOnly.judgeModels.map(m => m.model)).toEqual(['openai/gpt-6.2-sol']);
  });

  it('reports providers without a key, and never asks Ollama for one', () => {
    const summary = summarizeLive([
      node('a', 'agent', { model: 'openai/gpt-6-luna' }),
      node('b', 'agent', { model: 'ollama/llama3.2' }),
    ], () => false);

    expect(summary.missingKeys).toEqual(['openai']);
    expect(summary.agentModels.find(m => m.provider === 'ollama')).toMatchObject({ hasKey: true, priced: true });
  });

  it('has no price for a model the hosted provider does not list', () => {
    const [use] = summarizeLive([node('a', 'agent', { model: 'openai/gpt-4o-mini' })], allKeys).agentModels;
    expect(use).toMatchObject({
      priced: false, providerKnown: true, displayName: 'gpt-4o-mini',
      inputPricePerMillion: null, outputPricePerMillion: null,
    });
    expect(priceLabel(use)).toBe('price not known');
  });

  describe('providers added at run time', () => {
    beforeAll(() => {
      registerProvider(fake('local', {
        pricing: 'unknown',
        requiresApiKey: false,
        // A server lists the model, with no price to go by
        models: [{
          id: 'meta-llama/llama-3.1-70b', displayName: 'meta-llama/llama-3.1-70b', provider: 'local',
          contextWindow: 128000, inputPricePerMillion: 0, outputPricePerMillion: 0,
        }],
      }));
      registerProvider(fake('free-fake', { pricing: 'free', requiresApiKey: false }));
    });

    afterAll(() => {
      unregisterProvider('local');
      unregisterProvider('free-fake');
    });

    const only = (model: string, hasKey = noKeys) => summarizeLive([node('a', 'agent', { model })], hasKey);

    it('has no price for an endpoint model, and asks no key for it', () => {
      const summary = only('local/meta-llama/llama-3.1-70b');
      const [use] = summary.agentModels;

      expect(use).toMatchObject({
        provider: 'local', displayName: 'meta-llama/llama-3.1-70b', providerKnown: true, hasKey: true,
        priced: false, inputPricePerMillion: null, outputPricePerMillion: null,
      });
      expect(priceLabel(use)).toBe('price not known');
      expect(summary.missingKeys).toEqual([]);
      expect(summary.unknownProviders).toEqual([]);
    });

    it('prices a free provider\'s model at zero, listed or not', () => {
      const summary = only('free-fake/not-listed');
      const [use] = summary.agentModels;

      expect(use).toMatchObject({ priced: true, inputPricePerMillion: 0, outputPricePerMillion: 0, hasKey: true });
      expect(priceLabel(use)).toBe('local, free');
      expect(summary.missingKeys).toEqual([]);
    });

    it('names a provider that does not exist, and does not ask a key for it', () => {
      const summary = summarizeLive([
        node('a', 'agent', { model: 'gone/some-model' }),
        node('b', 'agent', { model: 'gone/other-model' }),
        node('c', 'agent', { model: 'openai/gpt-6-luna' }),
      ], allKeys);

      expect(summary.agentModels[0]).toMatchObject({
        providerKnown: false, hasKey: false, priced: false,
        inputPricePerMillion: null, outputPricePerMillion: null,
      });
      expect(summary.unknownProviders).toEqual(['gone']);
      expect(summary.missingKeys).toEqual([]);
    });
  });

  it('lists a Score node\'s judge, and not a Score node that checks rules', () => {
    const judge = { model: 'anthropic/claude-haiku-5-5', rubric: 'Clear?', scale: '1-5', passMark: 3 };
    const nodes = [
      node('tone', 'score', { mode: 'judge', rules: [], judge }),
      node('shape', 'score', { mode: 'rules', rules: [], judge }),
      node('broken', 'score', { mode: 'judge', rules: [], judge: { ...judge, model: 'no-slash' } }),
    ];

    const summary = summarizeLive(nodes, (provider) => provider !== 'anthropic');
    expect(summary.judgeModels.map(m => [m.model, m.usedBy])).toEqual([['anthropic/claude-haiku-5-5', ['tone']]]);
    expect(summary.missingKeys).toEqual(['anthropic']);
    expect(summarizeLive(nodes, allKeys, ['shape']).judgeModels).toEqual([]);
  });

  it('shows a listed model\'s price per million tokens', () => {
    const [use] = summarizeLive([node('a', 'agent', { model: 'openai/gpt-6-luna' })], allKeys).agentModels;
    expect(priceLabel(use)).toBe('$0.10 in / $0.50 out per 1M tokens');
  });

  it('lists LLM judges and the longest loop', () => {
    const summary = summarizeLive([
      node('route', 'router', { strategy: 'llm-judge', judgeModel: 'openai/gpt-6-luna', routes: [{ condition: {} }, { condition: {} }] }),
      node('keywords', 'router', { strategy: 'keyword', judgeModel: 'openai/gpt-6.2-sol', routes: [] }),
      node('loop', 'loop', { maxIterations: 4, breakCondition: { type: 'llm-judge', provider: 'anthropic', model: 'claude-haiku-4-5-20251001' } }),
      node('short', 'loop', { maxIterations: 2 }),
    ], allKeys);

    expect(summary.judgeModels.map(m => [m.model, m.usedBy])).toEqual([
      ['openai/gpt-6-luna', ['route']],
      ['anthropic/claude-haiku-4-5-20251001', ['loop']],
    ]);
    expect(summary.maxLoopIterations).toBe(4);
  });

  it('describes every built-in template without missing an agent', () => {
    for (const template of BUILT_IN_TEMPLATES) {
      const { nodes } = template.buildWorkflow('anthropic/claude-haiku-4-5-20251001');
      const summary = summarizeLive(nodes, allKeys);
      const agents = nodes.filter(n => n.type === 'agent').length;
      expect(summary.agentModels.reduce((sum, m) => sum + m.usedBy.length, 0), template.name).toBe(agents);
    }
  });
});
