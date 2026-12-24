import { describe, it, expect } from 'vitest'
import { getModelConfig, getModelsByProvider, allModels } from '@/lib/providers/pricing'
import { DEFAULT_PROVIDER_ORDER } from '@/lib/providers/default-model'

describe('pricing table', () => {
  it('returns model config for a known model ID', () => {
    const config = getModelConfig('gpt-6-luna')
    expect(config).toBeDefined()
    expect(config?.provider).toBe('openai')
    expect(config?.inputPricePerMillion).toBeGreaterThanOrEqual(0)
    expect(config?.outputPricePerMillion).toBeGreaterThanOrEqual(0)
  })

  it('returns undefined for an unknown model ID', () => {
    expect(getModelConfig('not-a-real-model')).toBeUndefined()
  })

  it('returns all models for a given provider', () => {
    const openaiModels = getModelsByProvider('openai')
    expect(openaiModels.length).toBeGreaterThan(0)
    openaiModels.forEach(m => expect(m.provider).toBe('openai'))
  })

  it('all models have required fields', () => {
    allModels.forEach(model => {
      expect(model.id).toBeTruthy()
      expect(model.displayName).toBeTruthy()
      expect(model.provider).toBeTruthy()
      expect(model.contextWindow).toBeGreaterThan(0)
      expect(typeof model.inputPricePerMillion).toBe('number')
      expect(typeof model.outputPricePerMillion).toBe('number')
    })
  })

  it.each(DEFAULT_PROVIDER_ORDER)('marks exactly one %s model as the default', (provider) => {
    expect(getModelsByProvider(provider).filter(m => m.isDefault)).toHaveLength(1)
  })

  it('lists each model ID once', () => {
    const ids = allModels.map(m => m.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('compare-mode defaults and built-in templates only use models in the table', async () => {
    const { initialWorkflowState } = await import('@/lib/store/workflow-store')
    const { BUILT_IN_TEMPLATES } = await import('@/lib/templates/built-in')
    const used = new Set<string>(initialWorkflowState.compareProviders.map(p => p.model))
    for (const template of BUILT_IN_TEMPLATES) {
      for (const node of template.buildWorkflow().nodes) {
        const data = node.data as { model?: string; judgeModel?: string }
        if (data.model) used.add(data.model)
        if (data.judgeModel) used.add(data.judgeModel)
      }
    }
    for (const model of used) {
      const [provider, id] = model.split('/')
      expect(getModelConfig(id)?.provider, model).toBe(provider)
    }
  })
})
