/** What the lanes of a saved compare run put out, for the History drawer */

import type { CompareLane, LaneOutput } from '@/types/compare-run'

const isResult = (output: LaneOutput) => output.nodeType === 'result'

/** The Result nodes that any lane reached, once each, in the order first seen */
export function resultNodes(lanes: CompareLane[]): { nodeId: string; nodeName: string }[] {
  const names = new Map<string, string>()
  for (const { nodeId, nodeName } of lanes.flatMap((lane) => lane.outputs.filter(isResult))) {
    if (!names.has(nodeId)) names.set(nodeId, nodeName)
  }
  return [...names].map(([nodeId, nodeName]) => ({ nodeId, nodeName }))
}

/** A node's output in this lane, '' when the lane has none */
export function laneText(lane: CompareLane, nodeId: string): string {
  return lane.outputs.find((output) => output.nodeId === nodeId)?.output ?? ''
}

/** Everything but the Result nodes */
export function otherOutputs(lane: CompareLane): LaneOutput[] {
  return lane.outputs.filter((output) => !isResult(output))
}
