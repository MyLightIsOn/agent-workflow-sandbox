/**
 * The workflow that runs itself at the top of the About page. Everything the
 * hero shows (node states, edges, console lines) is a pure function of the
 * time since the cycle began, so the canvas and the console cannot drift
 * apart. Two cycles alternate: the router ships the post, or sends it to a
 * human editor first.
 */

export type HeroNodeId = 'brief' | 'researcher' | 'checker' | 'writer' | 'router' | 'editor' | 'post'
export type HeroRunState = 'idle' | 'executing' | 'completed'
export type HeroBranch = 'ship' | 'revise'

export interface HeroNode {
  id: HeroNodeId
  /** A node type from lib/node-types/visuals.ts */
  type: string
  name: string
  /** Centre, in the units of the hero's SVG view box */
  x: number
  y: number
  captionAbove?: boolean
}

export const HERO_NODES: HeroNode[] = [
  { id: 'brief', type: 'prompt', name: 'Brief', x: 64, y: 190 },
  { id: 'researcher', type: 'agent', name: 'Researcher', x: 212, y: 104 },
  { id: 'checker', type: 'agent', name: 'Fact checker', x: 212, y: 276 },
  { id: 'writer', type: 'agent', name: 'Writer', x: 356, y: 190 },
  { id: 'router', type: 'router', name: 'Good enough?', x: 492, y: 190, captionAbove: true },
  { id: 'editor', type: 'human-review', name: 'Editor', x: 612, y: 292 },
  { id: 'post', type: 'result', name: 'Post', x: 736, y: 190 },
]

export interface HeroEdge {
  id: string
  from: HeroNodeId
  to: HeroNodeId
  /** Set on the edges of one route out of the router: they carry output only in the cycle that takes it */
  branch?: HeroBranch
  label?: string
  /** Leaves from the bottom of the source, as a router's default route does */
  fromBottom?: boolean
}

export const HERO_EDGES: HeroEdge[] = [
  { id: 'e1', from: 'brief', to: 'researcher' },
  { id: 'e2', from: 'brief', to: 'checker' },
  { id: 'e3', from: 'researcher', to: 'writer' },
  { id: 'e4', from: 'checker', to: 'writer' },
  { id: 'e5', from: 'writer', to: 'router' },
  { id: 'e6', from: 'router', to: 'post', branch: 'ship', label: 'ship' },
  { id: 'e7', from: 'router', to: 'editor', branch: 'revise', label: 'revise', fromBottom: true },
  { id: 'e8', from: 'editor', to: 'post', branch: 'revise' },
]

/** When a node runs, in ms from the start of the cycle */
export interface HeroStep { id: HeroNodeId; start: number; end: number }

export interface HeroCycle {
  branch: HeroBranch
  steps: HeroStep[]
  /** The finished run starts to fade here */
  fadeAt: number
  /** The next cycle begins here */
  length: number
}

const SHARED_STEPS: HeroStep[] = [
  { id: 'brief', start: 600, end: 1200 },
  // The two agents start together and finish apart: they run in parallel
  { id: 'researcher', start: 1200, end: 3500 },
  { id: 'checker', start: 1200, end: 4100 },
  { id: 'writer', start: 4100, end: 6700 },
  { id: 'router', start: 6700, end: 7500 },
]

export const HERO_CYCLES: HeroCycle[] = [
  {
    branch: 'ship',
    steps: [...SHARED_STEPS, { id: 'post', start: 7500, end: 8100 }],
    fadeAt: 11200,
    length: 11800,
  },
  {
    branch: 'revise',
    steps: [...SHARED_STEPS, { id: 'editor', start: 7500, end: 9700 }, { id: 'post', start: 9700, end: 10300 }],
    fadeAt: 13400,
    length: 14000,
  },
]

/** The Run button is "pressed" this long into a cycle */
const RUN_PRESSED_AT = 300

const REPLIES: Record<HeroNodeId, string> = {
  brief: 'Write a launch post for offline mode.',
  researcher: 'Offline mode shipped in 4.2. The sync queue holds 500 edits. 1,200 people used the beta.',
  checker: 'Two claims verified. The 500-edit limit is per device, not per account.',
  writer: 'Your notes now work on a plane. Offline mode keeps up to 500 edits per device and syncs when you land.',
  router: '',
  editor: 'Approved with one edit by 1 of 1 reviewers.',
  post: 'Done. 6 nodes, $0.00 in mock mode.',
}

/** A reply is fully typed this far through its node's run, so it ends a little before the node does */
const TYPED_BY = 0.88

export interface HeroClock {
  /** Index into HERO_CYCLES */
  cycle: number
  /** ms since that cycle began */
  t: number
}

export const HERO_START: HeroClock = { cycle: 0, t: 0 }

/** A finished run that has not begun to fade: what is shown when motion is reduced */
export const HERO_FINISHED: HeroClock = { cycle: 0, t: HERO_CYCLES[0].fadeAt - 1 }

/** The clock after `elapsed` more ms; it moves to the next cycle when one ends */
export function advanceHeroClock(clock: HeroClock, elapsed: number): HeroClock {
  const t = clock.t + elapsed
  return t >= HERO_CYCLES[clock.cycle].length
    ? { cycle: (clock.cycle + 1) % HERO_CYCLES.length, t: 0 }
    : { cycle: clock.cycle, t }
}

function stepOf(cycle: HeroCycle, id: HeroNodeId): HeroStep | undefined {
  return cycle.steps.find((step) => step.id === id)
}

/** A node the cycle never reaches (the editor, when the post ships) stays idle */
export function heroNodeState(cycle: HeroCycle, id: HeroNodeId, t: number): HeroRunState {
  const step = stepOf(cycle, id)
  if (!step || t < step.start) return 'idle'
  return t < step.end ? 'executing' : 'completed'
}

export function heroNodeStates(cycle: HeroCycle, t: number): Record<HeroNodeId, HeroRunState> {
  return Object.fromEntries(
    HERO_NODES.map((node) => [node.id, heroNodeState(cycle, node.id, t)]),
  ) as Record<HeroNodeId, HeroRunState>
}

export type HeroStatus = 'Ready' | 'Running' | 'Completed'

export function heroStatus(cycle: HeroCycle, t: number): HeroStatus {
  if (t < RUN_PRESSED_AT) return 'Ready'
  return heroNodeState(cycle, 'post', t) === 'completed' ? 'Completed' : 'Running'
}

export interface HeroEdgeState {
  /** Marching ants: the edge is feeding a node that is running */
  flowing: boolean
  /** The route the router chose */
  taken: boolean
  /** A route the router did not choose */
  skipped: boolean
}

export function heroEdgeState(edge: HeroEdge, cycle: HeroCycle, t: number): HeroEdgeState {
  const routed = heroNodeState(cycle, 'router', t) === 'completed'
  const onPath = !edge.branch || edge.branch === cycle.branch
  return {
    flowing:
      onPath &&
      heroNodeState(cycle, edge.from, t) === 'completed' &&
      heroNodeState(cycle, edge.to, t) === 'executing',
    taken: Boolean(edge.branch) && onPath && routed,
    skipped: Boolean(edge.branch) && !onPath && routed,
  }
}

export interface HeroConsoleLine {
  id: HeroNodeId
  name: string
  text: string
  /** The line is still being written, so it ends in a cursor */
  typing: boolean
}

function typedReply(id: HeroNodeId, step: HeroStep, t: number): { text: string; typing: boolean } {
  const reply = REPLIES[id]
  if (t >= step.end) return { text: reply, typing: false }
  const progress = Math.min(1, (t - step.start) / ((step.end - step.start) * TYPED_BY))
  return { text: reply.slice(0, Math.ceil(reply.length * progress)), typing: true }
}

/** One line per node that has started, in the order the nodes are listed */
export function heroConsoleLines(cycle: HeroCycle, t: number): HeroConsoleLine[] {
  return HERO_NODES.flatMap((node): HeroConsoleLine[] => {
    const step = stepOf(cycle, node.id)
    if (!step || t < step.start) return []
    const line = { id: node.id, name: node.name }
    const running = t < step.end
    if (node.id === 'router') {
      return [running
        ? { ...line, text: 'Checking the draft against the brief', typing: true }
        : { ...line, text: `Route taken: ${cycle.branch}`, typing: false }]
    }
    if (node.id === 'editor' && running) {
      return [{ ...line, text: 'Paused. Waiting for a reviewer', typing: true }]
    }
    // The last line is the run's summary, so it appears whole when the run ends
    if (node.id === 'post' && running) return []
    return [{ ...line, ...typedReply(node.id, step, t) }]
  })
}
