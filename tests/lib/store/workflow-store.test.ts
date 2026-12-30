import { describe, it, expect, beforeEach } from 'vitest';
import { useWorkflowStore, initialWorkflowState, modelCallMode, withModelCallMode } from '@/lib/store/workflow-store';
import type { ScoreData, TypedNode } from '@/types';
import type { Edge } from '@xyflow/react';

// Helper to get a fresh store state
const getStore = () => useWorkflowStore.getState();
const resetStore = () => useWorkflowStore.setState({ ...initialWorkflowState });

beforeEach(() => {
  resetStore();
});

const makeNode = (id: string): TypedNode => ({
  id,
  type: 'agent',
  position: { x: 0, y: 0 },
  data: { name: `Node ${id}`, executionState: 'idle' },
} as TypedNode);

const makeEdge = (id: string): Edge => ({
  id,
  source: 'a',
  target: 'b',
});

describe('useWorkflowStore', () => {
  describe('setNodes', () => {
    it('sets nodes with an array', () => {
      const nodes = [makeNode('1'), makeNode('2')];
      getStore().setNodes(nodes);
      expect(getStore().nodes).toEqual(nodes);
    });

    it('sets nodes with an updater function', () => {
      const initial = [makeNode('1')];
      getStore().setNodes(initial);
      getStore().setNodes(prev => [...prev, makeNode('2')]);
      expect(getStore().nodes).toHaveLength(2);
      expect(getStore().nodes[1].id).toBe('2');
    });
  });

  describe('setEdges', () => {
    it('sets edges with an array', () => {
      const edges = [makeEdge('e1')];
      getStore().setEdges(edges);
      expect(getStore().edges).toEqual(edges);
    });

    it('sets edges with an updater function', () => {
      getStore().setEdges([makeEdge('e1')]);
      getStore().setEdges(prev => [...prev, makeEdge('e2')]);
      expect(getStore().edges).toHaveLength(2);
    });
  });

  describe('setLogs', () => {
    it('sets logs with an array', () => {
      getStore().setLogs(['line 1', 'line 2']);
      expect(getStore().logs).toEqual(['line 1', 'line 2']);
    });

    it('sets logs with an updater function', () => {
      getStore().setLogs(['line 1']);
      getStore().setLogs(prev => [...prev, 'line 2']);
      expect(getStore().logs).toEqual(['line 1', 'line 2']);
    });
  });

  describe('updateNodeData', () => {
    it('merges patch into the correct node', () => {
      const nodes = [makeNode('1'), makeNode('2')];
      getStore().setNodes(nodes);
      getStore().updateNodeData('1', { name: 'Updated', executionState: 'completed' });

      const updated = getStore().nodes.find(n => n.id === '1');
      expect(updated?.data.name).toBe('Updated');
      expect(updated?.data.executionState).toBe('completed');
    });

    it('does not modify other nodes', () => {
      const nodes = [makeNode('1'), makeNode('2')];
      getStore().setNodes(nodes);
      getStore().updateNodeData('1', { name: 'Changed' });

      const other = getStore().nodes.find(n => n.id === '2');
      expect(other?.data.name).toBe('Node 2');
    });
  });

  describe('setCurrentError', () => {
    it('sets the current error', () => {
      const error = { nodeId: 'n1', nodeName: 'My Node', message: 'Something went wrong' };
      getStore().setCurrentError(error);
      expect(getStore().currentError).toEqual(error);
    });

    it('clears the current error with null', () => {
      getStore().setCurrentError({ nodeId: 'n1', nodeName: 'N', message: 'err' });
      getStore().setCurrentError(null);
      expect(getStore().currentError).toBeNull();
    });
  });

  describe('setExecutionStatus', () => {
    it('updates execution status', () => {
      getStore().setExecutionStatus('running');
      expect(getStore().executionStatus).toBe('running');
    });

    it('updates to paused', () => {
      getStore().setExecutionStatus('paused');
      expect(getStore().executionStatus).toBe('paused');
    });

    it('updates to idle', () => {
      getStore().setExecutionStatus('running');
      getStore().setExecutionStatus('idle');
      expect(getStore().executionStatus).toBe('idle');
    });
  });
});

describe('workflow id', () => {
  it('gives a swapped-in workflow a new id', () => {
    getStore().replaceWorkflow({ nodes: [], edges: [] });
    const first = getStore().workflowId;
    getStore().replaceWorkflow({ nodes: [], edges: [], name: 'Other' });
    expect(first).toEqual(expect.any(String));
    expect(getStore().workflowId).toEqual(expect.any(String));
    expect(getStore().workflowId).not.toBe(first);
  });

  it('keeps the id it is given', () => {
    getStore().replaceWorkflow({ nodes: [], edges: [], id: 'wf-1' });
    expect(getStore().workflowId).toBe('wf-1');
  });
});

describe('the mode of a Score node', () => {
  const score = (data: Record<string, unknown>) =>
    ({ id: 's', type: 'score', position: { x: 0, y: 0 }, data: { name: 'Tone', rules: [], ...data } } as unknown as TypedNode);
  const judge = { model: 'openai/gpt-6-luna', rubric: 'Is it polite?', scale: 'pass-fail', passMark: 3 };

  it('is its judge\'s, mock when unset, and none in rule mode', () => {
    expect(modelCallMode(score({ mode: 'judge', judge }))).toBe('mock');
    expect(modelCallMode(score({ mode: 'judge', judge: { ...judge, mode: 'live' } }))).toBe('live');
    expect(modelCallMode(score({ mode: 'judge' }))).toBe('mock');
    expect(modelCallMode(score({ mode: 'rules', judge: { ...judge, mode: 'live' } }))).toBeNull();
  });

  it('is switched with the agents, keeping the judge\'s other settings', () => {
    const live = withModelCallMode(score({ mode: 'judge', judge }), 'live');
    expect((live.data as unknown as ScoreData).judge).toEqual({ ...judge, mode: 'live' });
    expect((withModelCallMode(live, 'mock').data as unknown as ScoreData).judge).toEqual({ ...judge, mode: 'mock' });
  });

  it('is left alone in rule mode, where nothing calls a model', () => {
    const rules = score({ mode: 'rules', judge });
    expect(withModelCallMode(rules, 'live')).toBe(rules);
    expect(withModelCallMode(rules, 'mock')).toBe(rules);
  });

  it('has a live judge behind rule mode set to mock, so switching back to it is not a live call nobody confirmed', () => {
    const hidden = score({ mode: 'rules', judge: { ...judge, mode: 'live' } });
    expect((withModelCallMode(hidden, 'mock').data as unknown as ScoreData).judge).toEqual({ ...judge, mode: 'mock' });
    expect(withModelCallMode(hidden, 'live')).toBe(hidden);
  });
});
