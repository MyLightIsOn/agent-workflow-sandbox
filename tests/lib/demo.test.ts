import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Edge } from '@xyflow/react';
import type { TypedNode } from '@/types';
import { isDemo } from '@/lib/demo';
import { saveRating, fetchAllRatings } from '@/lib/annotation/api';
import { useWorkflowStore, initialWorkflowState, modelCallMode, setLiveWarningDismissed } from '@/lib/store/workflow-store';
import { startVersionCompareRun } from '@/lib/store/compare-run';
import { getApiKey } from '@/lib/storage/api-keys';
import { braveSearchTool } from '@/lib/tools/web-search/brave';
import { getDb } from '@/lib/db/index';
import * as runs from '@/app/api/runs/route';
import * as run from '@/app/api/runs/[id]/route';
import * as runExport from '@/app/api/runs/[id]/export/route';
import * as runImport from '@/app/api/runs/import/route';
import * as runRows from '@/app/api/runs/[id]/rows/route';
import * as runStats from '@/app/api/runs/stats/route';
import * as runRatings from '@/app/api/runs/[id]/ratings/route';
import * as runPreferred from '@/app/api/runs/[id]/preferred/route';
import * as ratings from '@/app/api/ratings/route';
import * as ratingsImport from '@/app/api/ratings/import/route';
import * as templates from '@/app/api/templates/route';
import * as template from '@/app/api/templates/[id]/route';
import * as search from '@/app/api/search/route';
import { OllamaProvider } from '@/lib/providers/ollama';
import { getNodeExecutor } from '@/lib/execution/node-executor';
import { ExecutionEventEmitter } from '@/lib/execution/events';
import { MemoryManager } from '@/lib/execution/memory-manager';
import { AuditLog } from '@/lib/execution/audit-log';
import { demoBuildProblems } from '@/lib/demo-build-check';
import { unregisterProvider } from '@/lib/providers/registry';
import { getProvider, syncEndpointProviders } from '@/lib/providers';
import { OpenAICompatibleProvider } from '@/lib/providers/openai-compatible';
import '@/lib/execution/executors/agent-executor';
import '@/lib/execution/executors/router-executor';
import '@/lib/execution/executors/loop-executor';

// What a build made with NEXT_PUBLIC_DEMO=1 must not do, whatever the UI shows

const getStore = () => useWorkflowStore.getState();

const node = (id: string, type: string, data: Record<string, unknown> = {}): TypedNode =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } } as unknown as TypedNode);
const edge = (source: string, target: string): Edge => ({ id: `${source}-${target}`, source, target });

const liveWorkflow = () => ({
  nodes: [
    node('prompt', 'prompt', { text: 'hello' }),
    node('agent', 'agent', { model: 'openai/gpt-6-luna', prompt: 'Say hi', mode: 'live' }),
    node('router', 'router', { strategy: 'llm-judge', judgeMode: 'live', routes: [] }),
    node('score', 'score', { mode: 'judge', rules: [], judge: { model: 'openai/gpt-6-luna', rubric: 'Is it polite?', scale: 'pass-fail', passMark: 3, mode: 'live' } }),
    node('result', 'result'),
  ],
  edges: [edge('prompt', 'agent'), edge('agent', 'score'), edge('score', 'result')],
});

const modes = () => getStore().nodes.map(modelCallMode).filter(Boolean);

const demo = (on: boolean) => vi.stubEnv('NEXT_PUBLIC_DEMO', on ? '1' : '');

/** A browser whose storage holds one endpoint */
const storeEndpoint = (name: string) => {
  const stored = JSON.stringify([{ name, baseUrl: 'http://localhost:1234/v1' }]);
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'endpoints' ? stored : null) });
};

beforeEach(() => {
  getStore().cancel();
  useWorkflowStore.setState({ ...initialWorkflowState });
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}'))));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('isDemo', () => {
  it.each([['1', true], ['true', true], ['', false], ['0', false], ['false', false]])(
    'reads NEXT_PUBLIC_DEMO=%j as %s',
    (value, expected) => {
      vi.stubEnv('NEXT_PUBLIC_DEMO', value);
      expect(isDemo()).toBe(expected);
    },
  );

  it('is off when the variable is not set', () => {
    expect(isDemo()).toBe(false);
  });
});

describe('the demo: no live model calls', () => {
  beforeEach(() => demo(true));

  it('does not switch agents to live', () => {
    useWorkflowStore.setState({ nodes: [node('agent', 'agent', { mode: 'mock' })] });
    getStore().setAgentsMode('live');
    expect(modes()).toEqual(['mock']);
  });

  it('does not ask about going live, even with the warning dismissed', () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', { getItem: () => '1', setItem: () => {} });
    setLiveWarningDismissed(true);
    useWorkflowStore.setState({ nodes: [node('agent', 'agent', { mode: 'mock' })] });

    getStore().requestLive();

    expect(getStore().pendingLive).toBeNull();
    expect(modes()).toEqual(['mock']);
  });

  it('opens a workflow with live agents and judges in mock', () => {
    getStore().replaceWorkflow(liveWorkflow());
    expect(modes()).toEqual(['mock', 'mock', 'mock']);
  });

  it('runs a workflow that is somehow live in mock, and saves nothing to the server', async () => {
    // As restored from browser storage written before the demo flag existed
    const { nodes, edges } = liveWorkflow();
    useWorkflowStore.setState({ nodes: nodes.filter(n => n.id !== 'router'), edges });

    await getStore().run();

    // The agent and the Score node's judge
    expect(modes()).toEqual(['mock', 'mock']);
    expect((getStore().nodes.find(n => n.id === 'score')!.data as { lastScore?: { mock?: boolean } }).lastScore?.mock).toBe(true);
    expect(getStore().executionStatus).toBe('idle');
    expect(getStore().currentError).toBeNull();
    expect(getStore().logs.at(-1)).toContain('Done');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('has no API keys', () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', { getItem: () => 'sk-proj-AbC123dEf456GhI789' });
    expect(getApiKey('openai')).toBe('');
  });

  it('does not open Settings or Compare', () => {
    getStore().setSettingsOpen(true);
    getStore().setCompareMode(true);
    expect(getStore().settingsOpen).toBe(false);
    expect(getStore().compareMode).toBe(false);
  });

  it('does not compare two versions of a prompt', async () => {
    const versions = [{ id: 'one', number: 1, prompt: 'a', savedAt: 1 }, { id: 'two', number: 2, prompt: 'b', savedAt: 2 }];
    useWorkflowStore.setState({ nodes: [node('agent', 'agent', { mode: 'mock', prompt: 'b', promptVersions: versions, promptVersion: 2 })] });
    const pair = { agentId: 'agent', sides: ['one', 'two'] as [string, string] };

    getStore().setVersionCompare(pair);
    expect(getStore().versionCompare).toBeNull();
    expect(getStore().compareMode).toBe(false);

    await startVersionCompareRun(pair);
    expect(getStore().versionCompare).toBeNull();
    expect(getStore().executionStatus).toBe('idle');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers a web search with sample results, without the server', async () => {
    const result = await braveSearchTool.execute('weather in Lisbon', { maxResults: 5 });
    expect(result.success).toBe(true);
    expect(result.output).toMatch(/sample results/i);
    expect(result.output).toContain('weather in Lisbon');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the demo: below the store', () => {
  beforeEach(() => demo(true));

  const runNode = (type: string, nodeData: Record<string, unknown>, inputs: string[] = []) =>
    getNodeExecutor(type)!.execute({
      nodeId: 'n1',
      nodeType: type,
      nodeData,
      inputs,
      context: {
        emitter: new ExecutionEventEmitter(),
        workflowMemory: new MemoryManager('workflow'),
        auditLog: new AuditLog(),
        executionControl: { current: 'running' as const },
        loopIterations: {},
        loopExited: {},
      },
    } as never);

  const runAgent = (data: Record<string, unknown>) =>
    runNode('agent', { name: 'Agent', prompt: 'Say hi', ...data });

  // Ollama needs no key, so the missing demo keys do not stop a call to it
  const spyOnOllama = () =>
    vi.spyOn(getProvider('ollama')!, 'complete').mockRejectedValue(new Error('the demo called a model'));

  it.each(['llm-judge', 'keyword'])(
    'runs a live router judge as mock, with the %s strategy',
    async (strategy) => {
      const complete = spyOnOllama();
      try {
        const result = await runNode('router', {
          name: 'Router',
          strategy,
          judgeModel: 'ollama/llama3',
          judgeMode: 'live',
          routes: [{ id: 'r1', label: 'Urgent', condition: { type: 'llm-judge', judgePrompt: 'Urgent?' } }],
        }, ['help']);

        expect(result.dataPatch).toMatchObject({ executedRoute: 'r1' });
        expect(complete).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
      } finally {
        complete.mockRestore();
      }
    },
  );

  it('runs a live loop judge as mock', async () => {
    const complete = spyOnOllama();
    try {
      const result = await runNode('loop', {
        name: 'Loop',
        maxIterations: 3,
        breakCondition: { type: 'llm-judge', prompt: 'Good enough?', provider: 'ollama', model: 'llama3', mode: 'live' },
      }, ['draft']);

      expect(result.dataPatch).toMatchObject({ executedExit: false, currentIteration: 1 });
      expect(complete).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      complete.mockRestore();
    }
  });

  it('runs a live agent that reaches the executor as mock, Ollama included', async () => {
    const result = await runAgent({ mode: 'live', model: 'ollama/llama3' });
    expect(result.output).toContain('no model was called');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not suggest Live in the stock mock reply', async () => {
    const result = await runAgent({ mode: 'mock', model: 'openai/gpt-6-luna' });
    expect(result.output).toContain('no model was called');
    expect(result.output).not.toMatch(/live/i);
  });

  it('registers no endpoint, whatever is in browser storage', () => {
    storeEndpoint('demo-endpoint');

    expect(syncEndpointProviders()).toEqual([]);
    expect(getProvider('demo-endpoint')).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not watch browser storage for endpoints another tab adds', async () => {
    storeEndpoint('demo-endpoint');
    const page = new EventTarget();
    const listen = vi.spyOn(page, 'addEventListener');
    vi.stubGlobal('window', page);
    vi.resetModules();

    const index = await import('@/lib/providers');
    page.dispatchEvent(Object.assign(new Event('storage'), { key: 'endpoints' }));

    expect(listen.mock.calls.map(([type]) => type)).not.toContain('storage');
    expect(index.getProvider('demo-endpoint')).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('neither saves nor fetches ratings', async () => {
    await expect(saveRating('run-1', -1, { rating: 3 })).rejects.toThrow('demo');
    expect(await fetchAllRatings()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not look for Ollama on the visitor\'s machine', async () => {
    new OllamaProvider();
    await Promise.resolve();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('demoBuildProblems', () => {
  const key = 'sk-proj-AbC123dEf456GhI789';

  it('has nothing to say about a build that is not the demo', () => {
    expect(demoBuildProblems({ NEXT_PUBLIC_OPENAI_API_KEY: key, BRAVE_API_KEY: key })).toEqual([]);
  });

  it('has nothing to say about a demo build with no keys', () => {
    expect(demoBuildProblems({ NEXT_PUBLIC_DEMO: '1', NEXT_PUBLIC_OPENAI_API_KEY: '', NEXT_PUBLIC_ANTHROPIC_API_KEY: 'sk-ant-...' })).toEqual([]);
  });

  it.each(['NEXT_PUBLIC_OPENAI_API_KEY', 'NEXT_PUBLIC_ANTHROPIC_API_KEY', 'NEXT_PUBLIC_GOOGLE_API_KEY'])(
    'names %s when a demo build has it set',
    (name) => {
      expect(demoBuildProblems({ NEXT_PUBLIC_DEMO: '1', [name]: key })).toEqual([name]);
    },
  );
});

describe('outside the demo: below the store', () => {
  it('registers a stored endpoint', () => {
    demo(false);
    storeEndpoint('local');
    try {
      expect(syncEndpointProviders()).toEqual(['local']);
      expect(getProvider('local')).toBeInstanceOf(OpenAICompatibleProvider);
    } finally {
      unregisterProvider('local');
    }
  });

  it('looks for Ollama as before', async () => {
    demo(false);
    new OllamaProvider();
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('the demo: no server storage', () => {
  beforeEach(() => demo(true));

  it('does not open the database', () => {
    expect(() => getDb()).toThrow(/demo/i);
  });

  const request = (method = 'GET') =>
    new Request('http://localhost/api', { method, ...(method !== 'GET' && method !== 'DELETE' && { body: '{}' }) }) as never;
  const context = { params: Promise.resolve({ id: 'x' }) };

  it.each([
    ['GET /api/runs', () => runs.GET(request())],
    ['POST /api/runs', () => runs.POST(request('POST'))],
    ['GET /api/runs/[id]', () => run.GET(request(), context)],
    ['DELETE /api/runs/[id]', () => run.DELETE(request('DELETE'), context)],
    ['PATCH /api/runs/[id]', () => run.PATCH(request('PATCH'), context)],
    ['POST /api/runs/[id]/rows', () => runRows.POST(request('POST'), context)],
    ['GET /api/runs/[id]/export', () => runExport.GET(request(), context)],
    ['POST /api/runs/import', () => runImport.POST(request('POST'))],
    ['GET /api/runs/stats', () => runStats.GET()],
    ['PUT /api/runs/[id]/ratings', () => runRatings.PUT(request('PUT'), context)],
    ['PUT /api/runs/[id]/preferred', () => runPreferred.PUT(request('PUT'), context)],
    ['GET /api/ratings', () => ratings.GET()],
    ['POST /api/ratings/import', () => ratingsImport.POST(request('POST'))],
    ['GET /api/templates', () => templates.GET()],
    ['POST /api/templates', () => templates.POST(request('POST'))],
    ['DELETE /api/templates/[id]', () => template.DELETE(request('DELETE'), context)],
    ['POST /api/search', () => search.POST(request('POST'))],
  ])('%s answers 404', async (_name, call) => {
    const response = await (call as () => Promise<Response> | Response)();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not available in the demo' });
  });
});

describe('outside the demo', () => {
  beforeEach(() => demo(false));

  it('switches agents to live as before', () => {
    useWorkflowStore.setState({ nodes: [node('agent', 'agent', { mode: 'mock' })] });
    getStore().setAgentsMode('live');
    expect(modes()).toEqual(['live']);
  });

  it('keeps the modes of a workflow that is opened', () => {
    getStore().replaceWorkflow(liveWorkflow());
    expect(modes()).toEqual(['live', 'live', 'live']);
  });

  it('reads a key saved in Settings', () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', { getItem: () => 'sk-proj-AbC123dEf456GhI789' });
    expect(getApiKey('openai')).toBe('sk-proj-AbC123dEf456GhI789');
  });

  it('opens Settings and Compare', () => {
    getStore().setSettingsOpen(true);
    getStore().setCompareMode(true);
    expect(getStore().settingsOpen).toBe(true);
    expect(getStore().compareMode).toBe(true);
  });
});
