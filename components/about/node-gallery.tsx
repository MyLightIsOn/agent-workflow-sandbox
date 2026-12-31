'use client'

import { useState } from 'react'
import { NodeShapeSvg, SHAPE_ICON_SHIFT, SHAPE_SIZE } from '@/components/nodes/node-shape'
import { NODE_GROUPS, NODE_VISUALS } from '@/lib/node-types/visuals'

/*
 * The eleven node types, drawn with the canvas's own shape and icon.
 * The switch puts every node in one run state, to show that colour only
 * reports state.
 */

/** Shapes differ in height; each tile gives its shape this much room so the shapes and their names line up */
const TALLEST_SHAPE = Math.max(...Object.values(SHAPE_SIZE).map((size) => size.h))

const STATES = [
  { value: 'idle', label: 'Idle' },
  { value: 'executing', label: 'Running' },
  { value: 'completed', label: 'Completed' },
  { value: 'error', label: 'Error' },
] as const

type State = (typeof STATES)[number]['value']

export function NodeGallery() {
  const [state, setState] = useState<State>('idle')

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="about-eyebrow">Run state</span>
        <div className="about-seg" role="group" aria-label="Run state shown on the nodes below">
          {STATES.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={state === value} onClick={() => setState(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap gap-x-6 gap-y-8">
        {NODE_GROUPS.map((group) => {
          const types = Object.entries(NODE_VISUALS).filter(([, visual]) => visual.group === group)
          return (
            <div key={group}>
              <p className="about-eyebrow mb-2 px-2">{group}</p>
              <div className="flex flex-wrap">
                {types.map(([type, visual]) => {
                  const Icon = visual.icon
                  return (
                    <div key={type} className="about-glyph-tile min-w-[86px]" title={visual.description}>
                      <div className="flex items-center justify-center" style={{ height: TALLEST_SHAPE }}>
                        <div className="node-glyph" data-state={state}>
                          <NodeShapeSvg
                            shape={visual.shape}
                            running={state === 'executing' ? (type === 'agent' ? 'agent' : 'other') : false}
                          />
                          <Icon className="node-glyph__icon" style={{ marginLeft: SHAPE_ICON_SHIFT[visual.shape] }} />
                        </div>
                      </div>
                      <span className="text-center text-[12px] leading-tight text-foreground/85">{visual.label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
