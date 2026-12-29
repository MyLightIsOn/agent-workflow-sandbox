/** What the lanes of a saved compare run put out, for the History drawer */

import type { CompareLane, LaneOutput } from '@/types/compare-run'

const isResult = (output: LaneOutput) => output.nodeType === 'result'

/**
 * The nodes whose output a lane can show: the Result nodes that any lane reached, once each, in
 * the order first seen. With none, the last output of the first lane that has any
 */
export function resultNodes(lanes: CompareLane[]): { nodeId: string; nodeName: string }[] {
  const names = new Map<string, string>()
  for (const { nodeId, nodeName } of lanes.flatMap((lane) => lane.outputs.filter(isResult))) {
    if (!names.has(nodeId)) names.set(nodeId, nodeName)
  }
  if (names.size > 0) return [...names].map(([nodeId, nodeName]) => ({ nodeId, nodeName }))

  const last = lanes.find((lane) => lane.outputs.length > 0)?.outputs.at(-1)
  return last ? [{ nodeId: last.nodeId, nodeName: last.nodeName }] : []
}

/** A node's output in this lane, '' when the lane has none */
export function laneText(lane: CompareLane, nodeId: string): string {
  return lane.outputs.find((output) => output.nodeId === nodeId)?.output ?? ''
}

/** Everything but the Result nodes and the node being shown */
export function otherOutputs(lane: CompareLane, shownNodeId: string | null): LaneOutput[] {
  return lane.outputs.filter((output) => !isResult(output) && output.nodeId !== shownNodeId)
}
