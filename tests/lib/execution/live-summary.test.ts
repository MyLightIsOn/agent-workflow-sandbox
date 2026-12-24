import { describe, it, expect } from 'vitest';
import { summarizeLive } from '@/lib/execution/live-summary';
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in';
import type { TypedNode } from '@/types';

const node = (id: string, type: string, data: Record<string, unknown>): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);

const allKeys = () => true;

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
        inputPricePerMillion: 1, outputPricePerMillion: 5, listed: true, hasKey: true,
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

  it('covers only the nodes being switched', () => {
    const nodes = [
      node('a', 'agent', { model: 'openai/gpt-6-luna' }),
      node('b', 'agent', { model: 'google/gemini-2.5-flash' }),
      node('route', 'router', { strategy: 'llm-judge', judgeModel: 'openai/gpt-6.2-sol', routes: [{ condition: {} }] }),
    ];
    const oneAgent = summarizeLive(nodes, allKeys, ['b']);
    expect(oneAgent.agentModels.map(m => m.model)).toEqual(['google/gemini-2.5-flash']);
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
    expect(summary.agentModels.find(m => m.provider === 'ollama')).toMatchObject({ hasKey: true, listed: true });
  });

  it('flags a model that is no longer listed', () => {
    const [use] = summarizeLive([node('a', 'agent', { model: 'openai/gpt-4o-mini' })], allKeys).agentModels;
    expect(use).toMatchObject({ listed: false, displayName: 'gpt-4o-mini', inputPricePerMillion: null });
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
