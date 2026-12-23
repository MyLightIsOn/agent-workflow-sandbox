import { describe, it, expect } from 'vitest';
import type { Edge } from '@xyflow/react';
import type { TypedNode } from '@/types';
import { flowingEdgeIds } from '@/lib/execution/flowing-edges';

const node = (id: string, executionState?: string): TypedNode =>
  ({ id, type: 'agent', position: { x: 0, y: 0 }, data: { name: id, executionState } } as unknown as TypedNode);
const edge = (source: string, target: string): Edge => ({ id: `${source}-${target}`, source, target });

describe('flowingEdgeIds', () => {
  it('is empty when nothing is running', () => {
    const nodes = [node('a', 'completed'), node('b', 'idle')];
    expect([...flowingEdgeIds(nodes, [edge('a', 'b')])]).toEqual([]);
  });

  it('names the edges that feed a running node', () => {
    const nodes = [node('a', 'completed'), node('b', 'completed'), node('c', 'executing'), node('d')];
    const edges = [edge('a', 'c'), edge('b', 'c'), edge('c', 'd')];
    expect([...flowingEdgeIds(nodes, edges)]).toEqual(['a-c', 'b-c']);
  });

  it('leaves out an edge from a node that did not run, such as a branch not taken', () => {
    const nodes = [node('taken', 'completed'), node('skipped', 'idle'), node('merge', 'executing')];
    const edges = [edge('taken', 'merge'), edge('skipped', 'merge')];
    expect([...flowingEdgeIds(nodes, edges)]).toEqual(['taken-merge']);
  });

  it('ignores an edge whose node is gone', () => {
    expect([...flowingEdgeIds([node('b', 'executing')], [edge('a', 'b')])]).toEqual([]);
  });
});
