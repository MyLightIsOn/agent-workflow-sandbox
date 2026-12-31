import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Edge } from '@xyflow/react';
import { useWorkflowStore, initialWorkflowState } from '@/lib/store/workflow-store';
import {
  startWorkflowHistory,
  HISTORY_LIMIT,
  MERGE_WINDOW_MS,
  type WorkflowHistory,
} from '@/lib/store/workflow-history';
import type { TypedNode } from '@/types';
import { restoreVersion, saveVersion } from '@/lib/prompt-versions/versions';

const getStore = () => useWorkflowStore.getState();

const node = (
  id: string,
  type = 'prompt',
  data: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data }, ...extra } as unknown as TypedNode);

const edge = (source: string, target: string): Edge => ({ id: `${source}-${target}`, source, target });

const ids = () => getStore().nodes.map(n => n.id);
const dataOf = (id: string) => getStore().nodes.find(n => n.id === id)!.data as Record<string, unknown>;
const positionOf = (id: string) => getStore().nodes.find(n => n.id === id)!.position;

/** Puts a workflow on the canvas the way opening one does: nothing to undo afterwards */
const open = (nodes: TypedNode[], edges: Edge[] = []) => getStore().replaceWorkflow({ nodes, edges });

/** Changes one node the way React Flow does while dragging, selecting or measuring */
const patchNode = (id: string, patch: Record<string, unknown>) =>
  getStore().setNodes(nodes => nodes.map(n => (n.id === id ? ({ ...n, ...patch } as TypedNode) : n)));

/** The end of one user action: changes made in the same tick are one step */
const tick = () => Promise.resolve();

/** Long enough that the next edit is not taken for more typing */
const pause = () => vi.advanceTimersByTime(MERGE_WINDOW_MS + 100);

let h: WorkflowHistory;

beforeEach(() => {
  vi.useFakeTimers();
  useWorkflowStore.setState({ ...initialWorkflowState, workflowId: 'w1' });
  h = startWorkflowHistory();
});

afterEach(() => {
  h.stop();
  vi.useRealTimers();
});

describe('undo and redo', () => {
  it('has nothing to undo at the start', async () => {
    expect(getStore().canUndo).toBe(false);
    expect(getStore().canRedo).toBe(false);
    expect(h.undo()).toBe(false);
    expect(h.redo()).toBe(false);
  });

  it('undoes and redoes adding a node', async () => {
    getStore().setNodes([node('a')]); await tick();
    expect(getStore().canUndo).toBe(true);

    expect(h.undo()).toBe(true);
    expect(ids()).toEqual([]);
    expect(getStore().canUndo).toBe(false);
    expect(getStore().canRedo).toBe(true);

    expect(h.redo()).toBe(true);
    expect(ids()).toEqual(['a']);
    expect(getStore().canRedo).toBe(false);
  });

  it('undoes deleting a node together with its edges', async () => {
    open([node('a'), node('b')], [edge('a', 'b')]); await tick();
    // React Flow removes the node and its edges in two updates
    getStore().setEdges([]);
    getStore().setNodes(nodes => nodes.filter(n => n.id !== 'b'));
    await tick();

    expect(h.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'b']);
    expect(getStore().edges.map(e => e.id)).toEqual(['a-b']);
  });

  it('takes changes made in separate ticks as separate steps', async () => {
    open([node('a'), node('b')], [edge('a', 'b')]); await tick();
    getStore().setEdges([]); await tick();
    getStore().setNodes(nodes => nodes.filter(n => n.id !== 'b')); await tick();

    h.undo();
    expect(ids()).toEqual(['a', 'b']);
    expect(getStore().edges).toEqual([]);
    h.undo();
    expect(getStore().edges.map(e => e.id)).toEqual(['a-b']);
  });

  it('undoes a connection', async () => {
    open([node('a'), node('b')]); await tick();
    getStore().setEdges([edge('a', 'b')]); await tick();

    h.undo();
    expect(getStore().edges).toEqual([]);
    h.redo();
    expect(getStore().edges.map(e => e.id)).toEqual(['a-b']);
  });

  it('undoes a property edit', async () => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();

    h.undo();
    expect(dataOf('a').text).toBe('before');
    h.redo();
    expect(dataOf('a').text).toBe('after');
  });

  it('undoes the Mock / Live switch in one step', async () => {
    open([node('a', 'agent', { mode: 'mock' }), node('b', 'agent', { mode: 'mock' })]); await tick();
    getStore().setAgentsMode('live'); await tick();
    expect(dataOf('a').mode).toBe('live');

    h.undo();
    expect(dataOf('a').mode).toBe('mock');
    expect(dataOf('b').mode).toBe('mock');
    expect(h.undo()).toBe(false);
  });

  it('empties redo when a new edit is made', async () => {
    getStore().setNodes([node('a')]); await tick();
    h.undo();
    getStore().setNodes([node('b')]); await tick();

    expect(getStore().canRedo).toBe(false);
    expect(h.redo()).toBe(false);
    expect(ids()).toEqual(['b']);
  });

  it('does not record its own restores', async () => {
    getStore().setNodes([node('a')]); await tick();
    pause();
    getStore().setNodes(nodes => [...nodes, node('b')]); await tick();

    h.undo();
    expect(ids()).toEqual(['a']);
    expect(getStore().canUndo).toBe(true);
    h.redo();
    expect(ids()).toEqual(['a', 'b']);
    h.undo();
    h.undo();
    expect(ids()).toEqual([]);
    expect(getStore().canUndo).toBe(false);
    expect(h.undo()).toBe(false);
  });

  it(`keeps at most ${HISTORY_LIMIT} steps`, async () => {
    open([node('a', 'prompt', { text: '0' })]); await tick();
    for (let i = 1; i <= HISTORY_LIMIT + 5; i++) {
      pause();
      getStore().updateNodeData('a', { text: String(i) } as never); await tick();
    }

    let undone = 0;
    while (h.undo()) undone++;
    expect(undone).toBe(HISTORY_LIMIT);
    expect(dataOf('a').text).toBe('5');
  });
});

describe('grouping', () => {
  it('records a drag as one step', async () => {
    open([node('a')]); await tick();
    patchNode('a', { dragging: true, position: { x: 30, y: 0 } }); await tick();
    patchNode('a', { dragging: true, position: { x: 60, y: 0 } }); await tick();
    patchNode('a', { dragging: true, position: { x: 90, y: 0 } }); await tick();
    expect(getStore().canUndo).toBe(false);
    patchNode('a', { dragging: false, position: { x: 90, y: 0 } }); await tick();

    expect(h.undo()).toBe(true);
    expect(positionOf('a')).toEqual({ x: 0, y: 0 });
    expect(h.undo()).toBe(false);
    h.redo();
    expect(positionOf('a')).toEqual({ x: 90, y: 0 });
  });

  it('ignores undo while a node is being dragged', async () => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();
    patchNode('a', { dragging: true, position: { x: 30, y: 0 } }); await tick();

    expect(h.undo()).toBe(false);
    expect(dataOf('a').text).toBe('after');
    expect(positionOf('a')).toEqual({ x: 30, y: 0 });
  });

  it('merges a held arrow key into one step', async () => {
    open([node('a'), node('b')]); await tick();
    // React Flow moves the selection a little on each key repeat, never marked as dragging
    for (let x = 5; x <= 50; x += 5) {
      vi.advanceTimersByTime(30);
      patchNode('a', { position: { x, y: 0 } }); await tick();
    }

    expect(h.undo()).toBe(true);
    expect(positionOf('a')).toEqual({ x: 0, y: 0 });
    expect(h.undo()).toBe(false);
  });

  it('takes moves of different nodes as separate steps', async () => {
    open([node('a'), node('b')]); await tick();
    patchNode('a', { position: { x: 5, y: 0 } }); await tick();
    patchNode('b', { position: { x: 5, y: 0 } }); await tick();

    h.undo();
    expect(positionOf('a')).toEqual({ x: 5, y: 0 });
    expect(positionOf('b')).toEqual({ x: 0, y: 0 });
  });

  it('takes a move after a pause as a new step', async () => {
    open([node('a')]); await tick();
    patchNode('a', { position: { x: 5, y: 0 } }); await tick();
    pause();
    patchNode('a', { position: { x: 10, y: 0 } }); await tick();

    h.undo();
    expect(positionOf('a')).toEqual({ x: 5, y: 0 });
  });

  it('does not merge typing into a move of the same node', async () => {
    open([node('a', 'prompt', { text: '' })]); await tick();
    patchNode('a', { position: { x: 5, y: 0 } }); await tick();
    getStore().updateNodeData('a', { text: 'x' } as never); await tick();

    h.undo();
    expect(positionOf('a')).toEqual({ x: 5, y: 0 });
    expect(dataOf('a').text).toBe('');
  });

  it('merges a burst of typing in one node into one step', async () => {
    open([node('a', 'prompt', { text: '' })]); await tick();
    for (const text of ['h', 'he', 'hel']) {
      vi.advanceTimersByTime(100);
      getStore().updateNodeData('a', { text } as never); await tick();
    }

    expect(h.undo()).toBe(true);
    expect(dataOf('a').text).toBe('');
    expect(h.undo()).toBe(false);
    h.redo();
    expect(dataOf('a').text).toBe('hel');
  });

  it('starts a new step after a pause in typing', async () => {
    open([node('a', 'prompt', { text: '' })]); await tick();
    getStore().updateNodeData('a', { text: 'one' } as never); await tick();
    pause();
    getStore().updateNodeData('a', { text: 'one two' } as never); await tick();

    h.undo();
    expect(dataOf('a').text).toBe('one');
    h.undo();
    expect(dataOf('a').text).toBe('');
  });

  it('does not merge edits to different nodes', async () => {
    open([node('a', 'prompt', { text: '' }), node('b', 'prompt', { text: '' })]); await tick();
    getStore().updateNodeData('a', { text: 'x' } as never); await tick();
    getStore().updateNodeData('b', { text: 'y' } as never); await tick();

    h.undo();
    expect(dataOf('a').text).toBe('x');
    expect(dataOf('b').text).toBe('');
  });

  it('does not merge a change to another setting of the same node', async () => {
    open([node('a', 'agent', { prompt: '', model: 'one' })]); await tick();
    getStore().updateNodeData('a', { prompt: 'x' } as never); await tick();
    getStore().updateNodeData('a', { prompt: 'xy' } as never); await tick();
    getStore().updateNodeData('a', { model: 'two' } as never); await tick();

    h.undo();
    expect(dataOf('a')).toMatchObject({ prompt: 'xy', model: 'one' });
    h.undo();
    expect(dataOf('a')).toMatchObject({ prompt: '', model: 'one' });
    expect(h.undo()).toBe(false);
  });

  it('does not merge typing into a field after typing in another', async () => {
    open([node('a', 'agent', { prompt: '', systemPrompt: '' })]); await tick();
    getStore().updateNodeData('a', { prompt: 'x' } as never); await tick();
    getStore().updateNodeData('a', { systemPrompt: 'y' } as never); await tick();
    getStore().updateNodeData('a', { systemPrompt: 'yz' } as never); await tick();

    h.undo();
    expect(dataOf('a')).toMatchObject({ prompt: 'x', systemPrompt: '' });
  });

  it('does not merge typing into the step that added the node', async () => {
    getStore().setNodes([node('a', 'prompt', { text: '' })]); await tick();
    getStore().updateNodeData('a', { text: 'x' } as never); await tick();

    h.undo();
    expect(ids()).toEqual(['a']);
    expect(dataOf('a').text).toBe('');
  });

  it('does not merge typing across an undo', async () => {
    open([node('a', 'prompt', { text: '' })]); await tick();
    getStore().updateNodeData('a', { text: 'x' } as never); await tick();
    getStore().updateNodeData('a', { text: 'xy' } as never); await tick();
    h.undo();
    getStore().updateNodeData('a', { text: 'z' } as never); await tick();

    h.undo();
    expect(dataOf('a').text).toBe('');
  });
});

describe('what is not an edit', () => {
  it('does not record selection or measuring', async () => {
    open([node('a')]); await tick();
    patchNode('a', { selected: true }); await tick();
    patchNode('a', { measured: { width: 80, height: 40 } }); await tick();
    getStore().setSelectedId('a');

    expect(getStore().canUndo).toBe(false);
  });

  it('does not record run state', async () => {
    open([node('a'), node('b', 'result')], [edge('a', 'b')]); await tick();
    getStore().updateNodeData('a', { executionState: 'error', executionError: 'boom' } as never); await tick();
    getStore().updateNodeData('b', { preview: 'out', executionState: 'completed' } as never); await tick();
    getStore().setEdges(edges => edges.map(e => ({ ...e, animated: true, style: { stroke: 'green' } }))); await tick();

    expect(getStore().canUndo).toBe(false);
  });

  it('does not record a workflow rename', async () => {
    open([node('a')]); await tick();
    getStore().setWorkflowName('Renamed');

    expect(getStore().canUndo).toBe(false);
  });

  it("keeps the last run's results on nodes that survive an undo", async () => {
    open([node('a', 'prompt', { text: 'before' }), node('r', 'result')]); await tick();
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();
    getStore().updateNodeData('a', { executionState: 'completed' } as never); await tick();
    getStore().updateNodeData('r', { preview: 'out', executionState: 'completed' } as never); await tick();

    h.undo();
    expect(dataOf('a')).toMatchObject({ text: 'before', executionState: 'completed' });
    expect(dataOf('r')).toMatchObject({ preview: 'out', executionState: 'completed' });
  });

  it('clears the selection when the selected node is gone', async () => {
    getStore().setNodes([node('a', 'prompt', {}, { selected: true })]); await tick();
    getStore().setSelectedId('a');

    h.undo();
    expect(getStore().selectedId).toBeNull();
    h.redo();
    expect(getStore().nodes[0]).not.toHaveProperty('selected');
  });

  it('keeps the selection when the selected node is still there', async () => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    patchNode('a', { selected: true }); await tick();
    getStore().setSelectedId('a');
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();

    h.undo();
    expect(getStore().selectedId).toBe('a');
    expect(getStore().nodes[0]).toMatchObject({ selected: true });
  });
});

describe('the canvas as a whole', () => {
  it('undoes Clear', async () => {
    open([node('a'), node('b')], [edge('a', 'b')]); await tick();
    const id = getStore().workflowId!;
    getStore().replaceWorkflow({ nodes: [], edges: [], id }); await tick();
    expect(ids()).toEqual([]);

    expect(h.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'b']);
    expect(getStore().edges.map(e => e.id)).toEqual(['a-b']);
  });

  it('starts fresh when the canvas is swapped', async () => {
    getStore().setNodes([node('a')]); await tick();
    h.undo();
    expect(getStore().canRedo).toBe(true);
    getStore().setNodes([node('a')]); await tick();
    getStore().replaceWorkflow({ nodes: [node('b')], edges: [] }); await tick();

    expect(getStore().canUndo).toBe(false);
    expect(getStore().canRedo).toBe(false);
    expect(h.undo()).toBe(false);
    expect(ids()).toEqual(['b']);
  });
});

describe('during a run', () => {
  it.each(['running', 'paused'] as const)('refuses while a run is %s', async (status) => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();
    getStore().setExecutionStatus(status);

    expect(h.undo()).toBe(false);
    expect(dataOf('a').text).toBe('after');
  });

  it.each(['idle', 'cancelled'] as const)('allows it again once the run is %s', async (status) => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();
    getStore().setExecutionStatus('running');
    getStore().setExecutionStatus(status);

    expect(h.undo()).toBe(true);
    expect(dataOf('a').text).toBe('before');
  });

  it('refuses redo while a run is running', async () => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();
    h.undo();
    getStore().setExecutionStatus('running');

    expect(h.redo()).toBe(false);
    expect(dataOf('a').text).toBe('before');
  });

  it('still records edits made during a run', async () => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    getStore().setExecutionStatus('running');
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();
    expect(h.undo()).toBe(false);
    getStore().setExecutionStatus('idle');

    expect(h.undo()).toBe(true);
    expect(dataOf('a').text).toBe('before');
  });

  it('refuses while a compare column is running', async () => {
    open([node('a', 'prompt', { text: 'before' })]); await tick();
    getStore().updateNodeData('a', { text: 'after' } as never); await tick();
    getStore().setCompareControls([{ current: 'idle' }, { current: 'running' }]);

    expect(h.undo()).toBe(false);
    getStore().setCompareControls([{ current: 'idle' }, { current: 'idle' }]);
    expect(h.undo()).toBe(true);
  });
});

describe('stop', () => {
  it('records nothing after it is stopped', async () => {
    h.stop();
    getStore().setNodes([node('a')]); await tick();

    expect(getStore().canUndo).toBe(false);
  });
});

describe('undo and prompt versions', () => {
  const v1 = { id: 'a', number: 1, prompt: 'first', savedAt: 1 };

  it('saving a version is one step, and undo removes the version', async () => {
    open([node('agent', 'agent', { prompt: 'second', promptVersions: [v1], promptVersion: 1 })]);
    getStore().updateNodeData('agent', saveVersion(dataOf('agent'), { id: 'b', now: 2 })!);
    await tick();
    expect(dataOf('agent')).toMatchObject({ promptVersion: 2 });
    expect(dataOf('agent').promptVersions).toHaveLength(2);

    expect(h.undo()).toBe(true);
    expect(dataOf('agent')).toMatchObject({ prompt: 'second', promptVersions: [v1], promptVersion: 1 });
    expect(getStore().canUndo).toBe(false);
  });

  it('restoring a version is one step, and undo brings the unsaved text back', async () => {
    open([node('agent', 'agent', { prompt: 'unsaved', systemPrompt: 'sys', promptVersions: [v1], promptVersion: 1 })]);
    getStore().updateNodeData('agent', restoreVersion(dataOf('agent'), 'a')!);
    await tick();
    expect(dataOf('agent')).toMatchObject({ prompt: 'first', promptVersion: 1 });
    expect(dataOf('agent').systemPrompt).toBeUndefined();

    expect(h.undo()).toBe(true);
    expect(dataOf('agent')).toMatchObject({ prompt: 'unsaved', systemPrompt: 'sys', promptVersion: 1 });
    expect(getStore().canUndo).toBe(false);
  });
});
