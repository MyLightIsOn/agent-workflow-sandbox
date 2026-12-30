import { describe, expect, it } from 'vitest'
import '@/lib/node-types/built-in/score'
import { getNodeType } from '@/lib/node-types/registry'
import { getNodeExecutor } from '@/lib/execution/node-executor'
import { NODE_VISUALS } from '@/lib/node-types/visuals'
import { defaultScoreData } from '@/lib/score/defaults'

describe('the Score node type', () => {
  it('is registered with an executor, a canvas component and a properties panel', () => {
    const def = getNodeType('score')!
    expect(def.executor).toBe(getNodeExecutor('score'))
    expect(def.canvasComponent).toBeTypeOf('function')
    expect(def.propertiesComponent).toBeTypeOf('function')
    expect(def.palette).toEqual({ label: 'Score', defaultData: defaultScoreData('') })
  })

  it('is a Processing node in the palette', () => {
    expect(NODE_VISUALS.score).toMatchObject({ label: 'Score', group: 'Processing', shape: 'square' })
  })
})
