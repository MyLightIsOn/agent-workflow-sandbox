'use client'

import { useEffect, useRef, useState } from 'react'
import { NodeShapeSvg, RunningStripesDefs, SHAPE_ICON_SHIFT, SHAPE_SIZE } from '@/components/nodes/node-shape'
import { getNodeVisual } from '@/lib/node-types/visuals'
import {
  HERO_CYCLES,
  HERO_EDGES,
  HERO_FINISHED,
  HERO_NODES,
  HERO_START,
  advanceHeroClock,
  heroConsoleLines,
  heroEdgeState,
  heroNodeStates,
  heroStatus,
  type HeroEdge,
  type HeroNode,
} from '@/lib/about/hero-timeline'

/** How often the hero is redrawn, and the most one redraw may move the clock (a throttled tab must not skip a run) */
const TICK_MS = 50
const MAX_STEP_MS = 120

/** Gap between a node's outline and the end of an edge */
const HANDLE_GAP = 4

function nodeById(id: string): HeroNode {
  return HERO_NODES.find((node) => node.id === id)!
}

function anchor(node: HeroNode, side: 'left' | 'right' | 'bottom'): [number, number] {
  const { w, h } = SHAPE_SIZE[getNodeVisual(node.type).shape]
  if (side === 'left') return [node.x - w / 2 - HANDLE_GAP, node.y]
  if (side === 'right') return [node.x + w / 2 + HANDLE_GAP, node.y]
  return [node.x, node.y + h / 2 + HANDLE_GAP]
}

/** The curve of an edge and where its label sits */
function edgePath(edge: HeroEdge): { d: string; label: [number, number] } {
  const [tx, ty] = anchor(nodeById(edge.to), 'left')
  if (edge.fromBottom) {
    const [sx, sy] = anchor(nodeById(edge.from), 'bottom')
    return { d: `M${sx},${sy} C${sx},${ty} ${sx + 30},${ty} ${tx},${ty}`, label: [sx + 4, sy + 34] }
  }
  const [sx, sy] = anchor(nodeById(edge.from), 'right')
  const bend = Math.max(28, (tx - sx) / 2)
  return {
    d: `M${sx},${sy} C${sx + bend},${sy} ${tx - bend},${ty} ${tx},${ty}`,
    label: [(sx + tx) / 2, (sy + ty) / 2],
  }
}

const PATHS = Object.fromEntries(HERO_EDGES.map((edge) => [edge.id, edgePath(edge)]))

/**
 * A small copy of the editor in which a workflow runs by itself, drawn with
 * the canvas's own node shapes and run states. It is decoration: the whole
 * thing is one image to a screen reader. It stops while off screen or in a
 * hidden tab, and shows a finished run when motion is reduced.
 *
 * It also renders the stripe patterns for running nodes, which the node
 * gallery further down the page uses too.
 */
export function HeroFlow() {
  const [clock, setClock] = useState(HERO_START)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setClock(HERO_FINISHED)
      return
    }
    let visible = true
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting })
    if (rootRef.current) observer.observe(rootRef.current)

    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const elapsed = now - last
      last = now
      if (!visible || document.hidden) return
      setClock((prev) => advanceHeroClock(prev, Math.min(elapsed, MAX_STEP_MS)))
    }, TICK_MS)
    return () => {
      window.clearInterval(timer)
      observer.disconnect()
    }
  }, [])

  const cycle = HERO_CYCLES[clock.cycle]
  const { t } = clock
  const states = heroNodeStates(cycle, t)
  const status = heroStatus(cycle, t)
  const routed = states.router === 'completed'
  const fade = { opacity: t >= cycle.fadeAt ? 0.25 : 1, transition: 'opacity 500ms ease' }

  return (
    <div
      ref={rootRef}
      className="about-window"
      role="img"
      aria-label="A workflow running in the editor: a brief goes to two agents in parallel, a writer drafts a post, a router decides whether it ships or goes to a human editor, and the console shows each reply as it streams."
    >
      <RunningStripesDefs />
      <div className="about-window__bar" aria-hidden>
        <span className="text-[12.5px] font-medium text-foreground/90">Launch post</span>
        <span className="about-status" data-status={status}>
          <span className="about-status__dot" />
          {status}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <span className="about-chip">Mock</span>
          <span className="about-run" data-active={status === 'Running'}>
            {status === 'Running' ? 'Running' : 'Run'}
          </span>
        </span>
      </div>

      <div className="about-canvas" aria-hidden>
        <svg viewBox="0 0 800 380" className="block h-auto w-full" style={fade}>
          {HERO_EDGES.map((edge) => {
            const { flowing, taken, skipped } = heroEdgeState(edge, cycle, t)
            const { d, label } = PATHS[edge.id]
            return (
              <g
                key={edge.id}
                className="about-edge"
                data-flowing={flowing || undefined}
                data-agent={nodeById(edge.to).type === 'agent' || undefined}
                data-skipped={skipped || undefined}
              >
                <path d={d} className="about-edge__path" />
                {edge.label && (
                  <g transform={`translate(${label[0]},${label[1]})`}>
                    <rect x={-22} y={-9} width={44} height={18} rx={9} className="about-edge__label-bg" />
                    <text textAnchor="middle" dy="3.5" className="about-edge__label" data-taken={taken || undefined}>
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            )
          })}

          {HERO_NODES.map((node) => {
            const visual = getNodeVisual(node.type)
            const { w, h } = SHAPE_SIZE[visual.shape]
            const state = states[node.id]
            const Icon = visual.icon
            // The editor is passed over when the router ships the post
            const skipped = routed && !cycle.steps.some((step) => step.id === node.id)
            return (
              <g
                key={node.id}
                transform={`translate(${node.x - w / 2},${node.y - h / 2})`}
                style={{ opacity: skipped ? 0.45 : 1, transition: 'opacity 400ms ease' }}
              >
                <g className="node-glyph about-node" data-state={state}>
                  <NodeShapeSvg
                    shape={visual.shape}
                    running={state === 'executing' ? (node.type === 'agent' ? 'agent' : 'other') : false}
                  />
                  <Icon x={w / 2 - 12 + SHAPE_ICON_SHIFT[visual.shape]} y={h / 2 - 12} width={24} height={24} strokeWidth={1.6} className="about-node__icon" />
                </g>
                <text x={w / 2} y={node.captionAbove ? -10 : h + 18} textAnchor="middle" className="about-node__name">
                  {node.name}
                </text>
                {node.type === 'agent' && (
                  <text x={w / 2} y={h + 32} textAnchor="middle" className="about-node__meta">mock</text>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      <div className="about-console" aria-hidden style={fade}>
        <div className="about-console__lines">
          {heroConsoleLines(cycle, t).map((line) => (
            <p key={line.id} className="about-console__line">
              <span className="about-console__name" data-agent={nodeById(line.id).type === 'agent' || undefined}>
                {line.name}
              </span>
              <span>
                {line.text}
                {line.typing && <span className="about-caret">▌</span>}
              </span>
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}
