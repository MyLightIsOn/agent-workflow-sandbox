import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { localStorageStash, STASH_KEY } from '@/lib/storage/workflow-stash';
import type { SavedWorkflow } from '@/lib/storage/workflow-db';
import type { TypedNode } from '@/types';

const workflow: SavedWorkflow = {
  id: 'a',
  name: 'A',
  updatedAt: 3,
  nodes: [{ id: 'n', type: 'prompt', position: { x: 0, y: 0 }, data: { text: 'hi' } } as unknown as TypedNode],
  edges: [],
};

let items: Map<string, string>;
let quota: number;

beforeEach(() => {
  items = new Map();
  quota = Infinity;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > quota) throw new DOMException('full', 'QuotaExceededError');
      items.set(key, value);
    },
    removeItem: (key: string) => { items.delete(key); },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('localStorageStash', () => {
  it('reads back what was written, and nothing after clear', () => {
    const stash = localStorageStash();
    expect(stash.read()).toBeNull();
    stash.write(workflow);
    expect(stash.read()).toEqual(workflow);
    stash.clear();
    expect(stash.read()).toBeNull();
  });

  it('a workflow too large for localStorage leaves nothing behind, not an older stash', () => {
    const stash = localStorageStash();
    stash.write(workflow);
    quota = 10;
    expect(() => stash.write({ ...workflow, name: 'Newer' })).not.toThrow();
    expect(stash.read()).toBeNull();
  });

  it('ignores anything that is not a workflow', () => {
    const stash = localStorageStash();
    items.set(STASH_KEY, 'not json {');
    expect(stash.read()).toBeNull();
    items.set(STASH_KEY, JSON.stringify({ id: 'a', nodes: 'nope' }));
    expect(stash.read()).toBeNull();
  });

  it('does nothing where there is no localStorage', () => {
    vi.stubGlobal('localStorage', undefined);
    const stash = localStorageStash();
    expect(() => stash.write(workflow)).not.toThrow();
    expect(stash.read()).toBeNull();
    expect(() => stash.clear()).not.toThrow();
  });
});
