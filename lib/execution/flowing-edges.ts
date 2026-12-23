import type { Edge } from '@xyflow/react';
import type { TypedNode } from '@/types';

const stateOf = (node: TypedNode | undefined) => (node?.data as { executionState?: string } | undefined)?.executionState;

/**
 * The edges that are carrying output into a node that is running right now:
 * the ones the canvas draws as marching ants. An edge from a node that has not
 * run (a branch the router did not take) carries nothing. Derived from node
 * states for display; nothing here is stored on the edge.
 */
export function flowingEdgeIds(nodes: TypedNode[], edges: Edge[]): Set<string> {
  const byId = new Map(nodes.map(node => [node.id, node]));
  return new Set(
    edges
      .filter(edge => stateOf(byId.get(edge.target)) === 'executing' && stateOf(byId.get(edge.source)) === 'completed')
      .map(edge => edge.id),
  );
}
