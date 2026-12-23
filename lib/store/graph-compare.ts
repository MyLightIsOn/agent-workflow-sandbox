import type { Edge } from '@xyflow/react';
import type { TypedNode } from '@/types';
import { stripRunState } from '@/lib/parseWorkflow';

export type Graph = { nodes: TypedNode[]; edges: Edge[] };

/** What React Flow keeps on a node or edge that is not part of the workflow */
const VIEW_ONLY = new Set(['selected', 'dragging', 'measured']);

/** True when two versions of a node or edge differ, if at all, only in view state */
function sameItem(a: object, b: object): boolean {
  if (a === b) return true;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (VIEW_ONLY.has(key) || left[key] === right[key]) continue;
    if (key === 'position') {
      const from = left.position as { x?: number; y?: number } | undefined;
      const to = right.position as { x?: number; y?: number } | undefined;
      if (from && to && from.x === to.x && from.y === to.y) continue;
    }
    return false;
  }
  return true;
}

/** Selecting, measuring and the like: nothing to save, and not worth serialising to find out */
export const sameItems = (a: readonly object[], b: readonly object[]): boolean =>
  a === b || (a.length === b.length && a.every((item, i) => sameItem(item, b[i])));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Equal by value: for the small nested objects (a tool's config, an edge's marker) an edit replaces */
const sameValue = (a: unknown, b: unknown): boolean =>
  a === b || (isObject(a) && isObject(b) && JSON.stringify(a) === JSON.stringify(b));

/** Key by key, so a large string that was not touched is compared by identity and never serialised */
function sameFields(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (VIEW_ONLY.has(key) || a[key] === b[key]) continue;
    if (key === 'data' && isObject(a.data) && isObject(b.data)) {
      const left = a.data;
      const right = b.data;
      const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
      if ([...keys].every(k => sameValue(left[k], right[k]))) continue;
      return false;
    }
    if (!sameValue(a[key], b[key])) return false;
  }
  return true;
}

const bare = (node: TypedNode) => stripRunState({ nodes: [node], edges: [] }).nodes[0] as unknown as Record<string, unknown>;
const bareEdge = (edge: Edge) => stripRunState({ nodes: [], edges: [edge] }).edges[0] as unknown as Record<string, unknown>;

/** Only an item that was replaced is copied and compared; the rest of the graph is passed over by identity */
const sameList = <T extends object>(a: readonly T[], b: readonly T[], strip: (item: T) => Record<string, unknown>): boolean =>
  a === b || (a.length === b.length && a.every((item, i) => item === b[i] || sameFields(strip(item), strip(b[i]))));

/**
 * True when two versions of the canvas are the same workflow: they differ, if
 * at all, only in view state or in what a run left behind. This is what
 * separates an edit from a run for the undo history.
 */
export function sameGraph(a: Graph, b: Graph): boolean {
  return sameList(a.nodes, b.nodes, bare) && sameList(a.edges, b.edges, bareEdge);
}

/** The settings of a node that differ between two versions of it, run state left out */
export function changedSettings(a: TypedNode, b: TypedNode): string[] {
  const left = bare(a).data as Record<string, unknown>;
  const right = bare(b).data as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].filter(key => !sameValue(left[key], right[key]));
}
