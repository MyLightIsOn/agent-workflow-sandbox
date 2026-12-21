import { describe, expect, it } from 'vitest'
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in'

describe('built-in templates', () => {
  // A new user has no API keys. Loading a template and pressing Run has to work.
  it.each(BUILT_IN_TEMPLATES.map((t) => [t.name, t] as const))('%s starts with every agent in mock mode', (_name, template) => {
    const agents = template.buildWorkflow().nodes.filter((n) => n.type === 'agent')
    for (const agent of agents) {
      expect((agent.data as { mode?: string }).mode).toBe('mock')
    }
  })
})
