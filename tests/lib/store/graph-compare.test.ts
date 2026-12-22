import { describe, it, expect } from 'vitest';
import type { Edge } from '@xyflow/react';
import { sameGraph } from '@/lib/store/graph-compare';
import type { TypedNode } from '@/types';

const node = (
  id: string,
  type = 'prompt',
  data: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data }, ...extra } as unknown as TypedNode);

const edge = (id: string, source: string, target: string, extra: Partial<Edge> = {}): Edge =>
  ({ id, source, target, ...extra });

const graph = (nodes: TypedNode[], edges: Edge[] = []) => ({ nodes, edges });

describe('sameGraph', () => {
  it('is true for the same arrays', () => {
    const g = graph([node('a')], [edge('e', 'a', 'b')]);
    expect(sameGraph(g, g)).toBe(true);
  });

  it('ignores run state on nodes', () => {
    const before = graph([
      node('a', 'tool', { kind: 'http' }),
      node('l', 'loop', { currentIteration: 0 }),
      node('r', 'result', { preview: '' }),
    ]);
    const after = graph([
      node('a', 'tool', { kind: 'http', executionState: 'completed', executionError: 'e', lastResult: 'x', chunks: ['c'] }),
      node('l', 'loop', { currentIteration: 3 }),
      node('r', 'result', { preview: 'x' }),
    ]);
    expect(sameGraph(before, after)).toBe(true);
  });

  it('ignores branch highlighting on edges', () => {
    const before = graph([node('a')], [edge('e', 'a', 'b')]);
    const after = graph(before.nodes, [edge('e', 'a', 'b', { style: { stroke: 'green' }, animated: true })]);
    expect(sameGraph(before, after)).toBe(true);
  });

  it('ignores selected, dragging and measured', () => {
    const before = graph([node('a')]);
    const after = graph([node('a', 'prompt', {}, { selected: true, dragging: true, measured: { width: 1, height: 2 } })]);
    expect(sameGraph(before, after)).toBe(true);
  });

  it('sees a moved node', () => {
    const before = graph([node('a')]);
    const after = graph([node('a', 'prompt', {}, { position: { x: 10, y: 0 } })]);
    expect(sameGraph(before, after)).toBe(false);
  });

  it('treats equal positions in different objects as the same', () => {
    expect(sameGraph(graph([node('a')]), graph([node('a')]))).toBe(true);
  });

  it('sees a changed data field', () => {
    expect(sameGraph(graph([node('a', 'prompt', { text: 'a' })]), graph([node('a', 'prompt', { text: 'ab' })]))).toBe(false);
  });

  it('treats equal nested config in different objects as the same', () => {
    const before = graph([node('a', 'tool', { config: { url: 'x' } })]);
    const after = graph([node('a', 'tool', { config: { url: 'x' } })]);
    expect(sameGraph(before, after)).toBe(true);
  });

  it('sees a changed nested config', () => {
    const before = graph([node('a', 'tool', { config: { url: 'x' } })]);
    const after = graph([node('a', 'tool', { config: { url: 'y' } })]);
    expect(sameGraph(before, after)).toBe(false);
  });

  it('sees an added, removed or reordered node or edge', () => {
    const a = node('a');
    const b = node('b');
    const e = edge('e', 'a', 'b');
    const f = edge('f', 'b', 'a');
    expect(sameGraph(graph([a]), graph([a, b]))).toBe(false);
    expect(sameGraph(graph([a, b]), graph([a]))).toBe(false);
    expect(sameGraph(graph([a, b]), graph([b, a]))).toBe(false);
    expect(sameGraph(graph([a], [e]), graph([a], []))).toBe(false);
    expect(sameGraph(graph([a], [e]), graph([a], [e, f]))).toBe(false);
    expect(sameGraph(graph([a], [e, f]), graph([a], [f, e]))).toBe(false);
  });

  it('sees an edge that was reconnected', () => {
    expect(sameGraph(graph([], [edge('e', 'a', 'b')]), graph([], [edge('e', 'a', 'c')]))).toBe(false);
  });
});
