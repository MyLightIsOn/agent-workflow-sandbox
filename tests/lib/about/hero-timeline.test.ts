import { describe, expect, it } from 'vitest'
import {
  HERO_CYCLES,
  HERO_EDGES,
  HERO_FINISHED,
  HERO_NODES,
  HERO_START,
  advanceHeroClock,
  heroConsoleLines,
  heroEdgeState,
  heroNodeState,
  heroNodeStates,
  heroStatus,
} from '@/lib/about/hero-timeline'
import { NODE_VISUALS } from '@/lib/node-types/visuals'

const [ship, revise] = HERO_CYCLES
const edge = (id: string) => HERO_EDGES.find((e) => e.id === id)!
const stepOf = (cycle: typeof ship, id: string) => cycle.steps.find((s) => s.id === id)!

/** Every 50 ms of a cycle, as the hero redraws it */
function ticks(cycle: typeof ship): number[] {
  return Array.from({ length: Math.ceil(cycle.length / 50) }, (_, i) => i * 50)
}

describe('the hero workflow', () => {
  it('is drawn with node types the canvas knows', () => {
    for (const node of HERO_NODES) expect(NODE_VISUALS[node.type], node.type).toBeDefined()
  })

  it('has edges and steps only between its own nodes', () => {
    const ids = new Set(HERO_NODES.map((n) => n.id))
    for (const e of HERO_EDGES) {
      expect(ids.has(e.from)).toBe(true)
      expect(ids.has(e.to)).toBe(true)
    }
    for (const cycle of HERO_CYCLES) {
      for (const step of cycle.steps) {
        expect(ids.has(step.id)).toBe(true)
        expect(step.end).toBeGreaterThan(step.start)
        expect(step.end).toBeLessThan(cycle.fadeAt)
      }
      expect(cycle.fadeAt).toBeLessThan(cycle.length)
    }
  })

  it('starts a node only when the nodes feeding it have finished', () => {
    for (const cycle of HERO_CYCLES) {
      for (const step of cycle.steps) {
        const feeding = HERO_EDGES
          .filter((e) => e.to === step.id && (!e.branch || e.branch === cycle.branch))
          .map((e) => stepOf(cycle, e.from))
        for (const source of feeding) expect(source.end, `${source.id} -> ${step.id}`).toBeLessThanOrEqual(step.start)
      }
    }
  })
})

describe('heroNodeState', () => {
  it('goes from idle to executing to completed', () => {
    const { start, end } = stepOf(ship, 'writer')
    expect(heroNodeState(ship, 'writer', start - 1)).toBe('idle')
    expect(heroNodeState(ship, 'writer', start)).toBe('executing')
    expect(heroNodeState(ship, 'writer', end - 1)).toBe('executing')
    expect(heroNodeState(ship, 'writer', end)).toBe('completed')
  })

  it('runs the two agents after the brief at the same time', () => {
    const t = stepOf(ship, 'researcher').start + 100
    const states = heroNodeStates(ship, t)
    expect(states.researcher).toBe('executing')
    expect(states.checker).toBe('executing')
    expect(states.writer).toBe('idle')
  })

  it('leaves the editor idle when the post ships', () => {
    for (const t of ticks(ship)) expect(heroNodeState(ship, 'editor', t)).toBe('idle')
  })

  it('sends the post to the editor before it is published in the other cycle', () => {
    const editor = stepOf(revise, 'editor')
    expect(heroNodeState(revise, 'editor', editor.start)).toBe('executing')
    expect(heroNodeState(revise, 'post', editor.end - 1)).toBe('idle')
    expect(heroNodeState(revise, 'post', revise.fadeAt)).toBe('completed')
  })

  it('never moves a node backwards within a cycle', () => {
    const order = { idle: 0, executing: 1, completed: 2 }
    for (const cycle of HERO_CYCLES) {
      for (const node of HERO_NODES) {
        let last = 0
        for (const t of ticks(cycle)) {
          const now = order[heroNodeState(cycle, node.id, t)]
          expect(now).toBeGreaterThanOrEqual(last)
          last = now
        }
      }
    }
  })
})

describe('heroEdgeState', () => {
  it('flows only into a node that is running, from one that has finished', () => {
    for (const cycle of HERO_CYCLES) {
      for (const t of ticks(cycle)) {
        for (const e of HERO_EDGES) {
          if (!heroEdgeState(e, cycle, t).flowing) continue
          expect(heroNodeState(cycle, e.to, t)).toBe('executing')
          expect(heroNodeState(cycle, e.from, t)).toBe('completed')
        }
      }
    }
  })

  it('feeds both agents while they run', () => {
    const t = stepOf(ship, 'researcher').start + 100
    expect(heroEdgeState(edge('e1'), ship, t).flowing).toBe(true)
    expect(heroEdgeState(edge('e2'), ship, t).flowing).toBe(true)
    expect(heroEdgeState(edge('e3'), ship, t).flowing).toBe(false)
  })

  it('marks no route before the router has decided', () => {
    const t = stepOf(ship, 'router').end - 1
    for (const id of ['e6', 'e7', 'e8']) {
      expect(heroEdgeState(edge(id), ship, t)).toEqual({ flowing: false, taken: false, skipped: false })
    }
  })

  it('takes "ship" in the first cycle and skips "revise"', () => {
    const t = stepOf(ship, 'post').start + 100
    expect(heroEdgeState(edge('e6'), ship, t)).toEqual({ flowing: true, taken: true, skipped: false })
    expect(heroEdgeState(edge('e7'), ship, t)).toEqual({ flowing: false, taken: false, skipped: true })
    expect(heroEdgeState(edge('e8'), ship, t)).toEqual({ flowing: false, taken: false, skipped: true })
  })

  it('takes "revise" in the second cycle, and the post is fed by the editor alone', () => {
    const reviewing = stepOf(revise, 'editor').start + 100
    expect(heroEdgeState(edge('e7'), revise, reviewing)).toEqual({ flowing: true, taken: true, skipped: false })
    expect(heroEdgeState(edge('e6'), revise, reviewing).skipped).toBe(true)

    const publishing = stepOf(revise, 'post').start + 100
    expect(heroEdgeState(edge('e8'), revise, publishing).flowing).toBe(true)
    expect(heroEdgeState(edge('e6'), revise, publishing).flowing).toBe(false)
  })

  it('never marks an edge that is not a route as taken or skipped', () => {
    for (const cycle of HERO_CYCLES) {
      const state = heroEdgeState(edge('e5'), cycle, cycle.fadeAt)
      expect(state.taken).toBe(false)
      expect(state.skipped).toBe(false)
    }
  })
})

describe('heroConsoleLines', () => {
  it('is empty before the first node starts', () => {
    expect(heroConsoleLines(ship, 0)).toEqual([])
  })

  it('has one line per node that has started, and only those', () => {
    for (const cycle of HERO_CYCLES) {
      for (const t of ticks(cycle)) {
        const lines = heroConsoleLines(cycle, t)
        expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length)
        for (const line of lines) expect(heroNodeState(cycle, line.id, t)).not.toBe('idle')
      }
    }
  })

  it('types two replies at once while the agents run in parallel', () => {
    const t = stepOf(ship, 'researcher').start + 500
    const typing = heroConsoleLines(ship, t).filter((l) => l.typing).map((l) => l.id)
    expect(typing).toEqual(['researcher', 'checker'])
  })

  it('only ever adds to a reply as it is typed, and finishes it before the node completes', () => {
    const { start, end } = stepOf(ship, 'writer')
    let last = ''
    for (let t = start; t < end; t += 50) {
      const line = heroConsoleLines(ship, t).find((l) => l.id === 'writer')!
      expect(line.typing).toBe(true)
      expect(line.text.startsWith(last)).toBe(true)
      last = line.text
    }
    const done = heroConsoleLines(ship, end).find((l) => l.id === 'writer')!
    expect(done.typing).toBe(false)
    // The whole reply was on screen while the node was still running
    expect(last).toBe(done.text)
  })

  it('names the route the router took', () => {
    const line = (cycle: typeof ship, t: number) => heroConsoleLines(cycle, t).find((l) => l.id === 'router')!
    expect(line(ship, stepOf(ship, 'router').start).typing).toBe(true)
    expect(line(ship, ship.fadeAt).text).toBe('Route taken: ship')
    expect(line(revise, revise.fadeAt).text).toBe('Route taken: revise')
  })

  it('shows the editor waiting, then the decision', () => {
    const { start, end } = stepOf(revise, 'editor')
    const line = (t: number) => heroConsoleLines(revise, t).find((l) => l.id === 'editor')!
    expect(line(start).text).toContain('Waiting for a reviewer')
    expect(line(end).text).toContain('Approved')
    expect(heroConsoleLines(ship, ship.fadeAt).some((l) => l.id === 'editor')).toBe(false)
  })

  it('ends with the summary, which appears only when the run is over', () => {
    const { start, end } = stepOf(ship, 'post')
    expect(heroConsoleLines(ship, start).some((l) => l.id === 'post')).toBe(false)
    const lines = heroConsoleLines(ship, end)
    expect(lines.at(-1)).toMatchObject({ id: 'post', typing: false })
    expect(lines.every((l) => !l.typing)).toBe(true)
  })
})

describe('heroStatus', () => {
  it('is Ready, then Running, then Completed', () => {
    expect(heroStatus(ship, 0)).toBe('Ready')
    expect(heroStatus(ship, stepOf(ship, 'brief').start)).toBe('Running')
    expect(heroStatus(ship, stepOf(ship, 'post').end - 1)).toBe('Running')
    expect(heroStatus(ship, stepOf(ship, 'post').end)).toBe('Completed')
  })
})

describe('advanceHeroClock', () => {
  it('moves time forward within a cycle', () => {
    expect(advanceHeroClock(HERO_START, 50)).toEqual({ cycle: 0, t: 50 })
  })

  it('alternates between the two cycles', () => {
    const second = advanceHeroClock({ cycle: 0, t: ship.length - 10 }, 50)
    expect(second).toEqual({ cycle: 1, t: 0 })
    expect(advanceHeroClock({ cycle: 1, t: revise.length - 10 }, 50)).toEqual({ cycle: 0, t: 0 })
  })
})

describe('HERO_FINISHED, shown when motion is reduced', () => {
  const cycle = HERO_CYCLES[HERO_FINISHED.cycle]

  it('is a completed run that has not started to fade', () => {
    expect(heroStatus(cycle, HERO_FINISHED.t)).toBe('Completed')
    expect(HERO_FINISHED.t).toBeLessThan(cycle.fadeAt)
  })

  it('has nothing running, flowing or typing', () => {
    expect(Object.values(heroNodeStates(cycle, HERO_FINISHED.t))).not.toContain('executing')
    expect(HERO_EDGES.some((e) => heroEdgeState(e, cycle, HERO_FINISHED.t).flowing)).toBe(false)
    expect(heroConsoleLines(cycle, HERO_FINISHED.t).some((l) => l.typing)).toBe(false)
  })
})
