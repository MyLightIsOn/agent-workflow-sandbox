# Custom Model IDs and OpenAI-Compatible Endpoints Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any model ID can be typed wherever a model is chosen, and the user can add several OpenAI-compatible endpoints in Settings that behave like built-in providers.

**Architecture:** Each endpoint is one instance of a new `OpenAICompatibleProvider`, registered in the existing provider registry under the endpoint's name, so the executor, judges, Compare and cost tracking find it by name as they do any provider. Model strings stay `provider/model-id` and are read by one first-slash parser. Two optional fields on `ModelProvider` (`requiresApiKey`, `pricing`) replace the `=== 'ollama'` special cases.

**Tech Stack:** Next.js 16 (Turbopack), React 19, TypeScript strict, Zustand, Vitest, the `openai` SDK (already a dependency), Tailwind 4. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-custom-models-and-endpoints-design.md`. Read it before starting a task; this plan does not repeat its reasoning.

## Global Constraints

- Run every command on Node 24: prefix with `export PATH=$HOME/.nvm/versions/node/v24.24.0/bin:$PATH`. Under another Node version the database tests fail with `ERR_DLOPEN_FAILED`.
- Never run `pnpm install` with a different pnpm major than the one on that PATH.
- Model strings are `provider/model-id`, split on the **first** slash. No `split('/')` on a model string may remain outside `lib/providers/model-id.ts`.
- Endpoint name: lowercase letters, digits and hyphens, starts with a letter, at most 32 characters, not `openai`, `anthropic`, `google` or `ollama`, unique, fixed after creation.
- Base URL: `http` or `https` only, trailing slash removed.
- No key or base URL in a workflow file, a stored run, or a URL. Endpoints and their keys live in localStorage only.
- In the demo build (`isDemo()`), there are no endpoints and none is registered.
- An existing saved workflow, saved template or stored run must still load and run.
- UI: semantic colour tokens only (`text-warning`, `text-muted-foreground`, …), `field` class for inputs, no raw palette classes.
- Exact copy:
  - unknown provider: ``No provider called `x`. Add it as an endpoint in Settings.``
  - malformed model: `Write the model as provider/model-id.`
  - unpriced: `No price is known for this model, so its cost shows as $0.`
  - price in the live dialog: `price not known`
  - unreachable server: `Could not reach the server. A local server has to allow requests from this page (CORS).`
- Commit messages end with the trailer `Claude-Session: https://claude.ai/code/session_01KEB8PKPxPFkH51LpkRywgv`.
- After each task: `pnpm typecheck && pnpm lint` pass, and the tests named in the task pass.

## Review Focus

1. **A model string with no slash** (`gpt-4o` in an old or hand-edited workflow): the node fails with `Write the model as provider/model-id.`; nothing throws on a null parse. Test in Task 1 (parser) and Task 2 (executor and judges).
2. **A workflow names an endpoint that was removed:** a live run fails that node with the unknown-provider message, and the live dialog lists it as a problem, not as a missing key. Tests in Task 2 and Task 7.
3. **A server that streams no usage chunk** (common for local servers): the run completes with 0 tokens and cost 0, never `NaN` or `undefined`. Test in Task 4.
4. **The `endpoints` entry in localStorage is corrupt** (not JSON, not an array, entries with bad names or URLs): `listEndpoints()` returns the valid entries and never throws, so the app still loads. Test in Task 3.
5. **`/models` answers in another shape or with 404:** the suggestion list stays empty, Test reports the error, and a typed ID still runs. Test in Task 4.

## File Structure

| File | Responsibility |
|------|----------------|
| `lib/providers/model-id.ts` (new) | `parseModel`, `formatModel` |
| `lib/providers/model-lookup.ts` (new) | Questions about a model string that need the registry: its config, whether it has a price, whether its provider needs a key |
| `lib/providers/base.ts` | `ModelProvider.requiresApiKey?`, `ModelProvider.pricing?` |
| `lib/providers/registry.ts` | `unregisterProvider` |
| `lib/storage/endpoints.ts` (new) | Endpoint list in localStorage, validation |
| `lib/providers/openai-compatible.ts` (new) | The provider class |
| `lib/providers/endpoint-sync.ts` (new) | Registry matches storage |
| `lib/providers/default-model.ts` | Endpoints as default-model candidates |
| `lib/providers/model-picker.ts` (new) | Suggestions and the one-line note, as pure functions |
| `components/model-picker.tsx` (new) | The text field with suggestions |
| `components/settings/endpoint-config.tsx` (new) | One endpoint card |
| `lib/execution/live-summary.ts`, `components/live-confirm-dialog.tsx` | "price not known", unknown providers |

---

### Task 0: Branch

- [ ] **Step 1:** `git switch -c custom-models-and-endpoints` from `marching-ants-colours-node-24` (it carries the Node 24 setup and `CLAUDE.md` edits this work builds on, and is not yet on `main`).
- [ ] **Step 2:** Commit the spec and this plan: `docs: design and plan for custom model IDs and OpenAI-compatible endpoints (#4)`.

### Task 1: One parser for model strings

**Files:**
- Create: `lib/providers/model-id.ts`, `tests/lib/providers/model-id.test.ts`
- Modify: `lib/providers/default-model.ts:65`, `lib/node-types/built-in/agent.tsx:38`, `lib/execution/live-summary.ts:39`, `lib/execution/route-evaluator.ts:261`, `lib/execution/executors/agent-executor.ts:151`, `components/settings/index.tsx:138`, `components/properties/model-calls.tsx:11`, `components/properties/loop-properties.tsx:41,187`, `components/history/trend-charts.tsx:109`

**Interfaces:**
- Produces:
  ```ts
  export interface ParsedModel { provider: string; id: string }
  export function parseModel(model: string): ParsedModel | null
  export function formatModel(provider: string, id: string): string
  export const MALFORMED_MODEL_MESSAGE = 'Write the model as provider/model-id.'
  ```

- [ ] **Step 1: Write the failing tests**

```ts
it.each([
  ['openai/gpt-6-luna', { provider: 'openai', id: 'gpt-6-luna' }],
  ['openrouter/meta-llama/llama-3.1-70b', { provider: 'openrouter', id: 'meta-llama/llama-3.1-70b' }],
  ['ollama/llama3.2:latest', { provider: 'ollama', id: 'llama3.2:latest' }],
])('parses %s', (model, parsed) => expect(parseModel(model)).toEqual(parsed));

it.each(['', 'gpt-4o', '/gpt-4o', 'openai/', '/'])('returns null for %j', (model) =>
  expect(parseModel(model)).toBeNull());

it('formats what it parses', () =>
  expect(formatModel('openrouter', 'meta-llama/llama-3.1-70b')).toBe('openrouter/meta-llama/llama-3.1-70b'));
```

- [ ] **Step 2:** Run `pnpm test tests/lib/providers/model-id.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the module. No trimming: the string is used as stored.
- [ ] **Step 4:** Replace every call site listed above with `parseModel` / `formatModel`. Where the old code destructured the split, handle `null`:
  - agent executor and route evaluator: `throw new Error(MALFORMED_MODEL_MESSAGE)` (the runner turns it into the node's error).
  - UI and summaries: fall back to showing the whole string.
  - `trend-charts.tsx`: show `parseModel(m.model)?.id ?? m.model` (the ID without its provider, not the last path segment).
  - `loop-properties.tsx:187`: the break condition keeps its two fields; write `provider` and `id` from `parseModel`.
- [ ] **Step 5:** `grep -rn "split(['\"]/['\"]" lib components app` returns nothing outside `lib/providers/model-id.ts`.
- [ ] **Step 6:** Run `pnpm test`. Expected: all pass (622 before this task, plus the new ones).
- [ ] **Step 7:** Commit: `refactor: one parser for model strings, split on the first slash`.

### Task 2: Providers say whether they need a key and how they are priced

**Files:**
- Create: `lib/providers/model-lookup.ts`, `tests/lib/providers/model-lookup.test.ts`
- Modify: `lib/providers/base.ts`, `lib/providers/ollama.ts`, `lib/execution/executors/agent-executor.ts:151-160`, `lib/execution/route-evaluator.ts:261-270`, `lib/execution/loop-evaluator.ts:113-121`, `lib/node-types/built-in/agent.tsx:47`
- Test: `tests/lib/execution/run-path.test.ts`

**Interfaces:**
- Consumes: `parseModel`, `MALFORMED_MODEL_MESSAGE` (Task 1).
- Produces, on `ModelProvider` in `base.ts` (both optional so existing providers and test fakes are unchanged):
  ```ts
  /** false for a provider that runs without a key (Ollama, an endpoint). Unset means true */
  requiresApiKey?: boolean;
  /** 'listed': a model has a price when it is in `models`. 'free': every model costs nothing.
   *  'unknown': no model has a known price. Unset means 'listed' */
  pricing?: 'listed' | 'free' | 'unknown';
  ```
- Produces, in `model-lookup.ts`:
  ```ts
  export function unknownProviderMessage(provider: string): string  // "No provider called `x`. Add it as an endpoint in Settings."
  export function needsApiKey(provider: string): boolean            // false when the provider is not registered
  export function findModelConfig(model: string): ModelConfig | undefined
  export function hasKnownPrice(model: string): boolean             // false for a malformed string or unknown provider
  ```
- Ollama sets `requiresApiKey = false` and `pricing = 'free'`.

- [ ] **Step 1: Write the failing tests** in `model-lookup.test.ts` with three fake providers registered (`listed-p` with model `a`, `free-p` with `pricing: 'free'`, `unknown-p` with `pricing: 'unknown'` and a listed model `b`):

```ts
expect(hasKnownPrice('listed-p/a')).toBe(true);
expect(hasKnownPrice('listed-p/not-listed')).toBe(false);
expect(hasKnownPrice('free-p/anything')).toBe(true);
expect(hasKnownPrice('unknown-p/b')).toBe(false);
expect(hasKnownPrice('nobody/x')).toBe(false);
expect(hasKnownPrice('no-slash')).toBe(false);
expect(needsApiKey('listed-p')).toBe(true);
expect(needsApiKey('free-p')).toBe(false);   // fake sets requiresApiKey: false
expect(findModelConfig('unknown-p/b')?.id).toBe('b');
expect(unknownProviderMessage('x')).toBe('No provider called `x`. Add it as an endpoint in Settings.');
```

- [ ] **Step 2: Write the failing run-path tests** (register a second fake, `nokey`, with `requiresApiKey: false`, and make sure no key is stored for it):
  - `runs a live agent on a provider that needs no key`: model `nokey/vendor/model-x`; the node completes and the provider received `model: 'vendor/model-x'`.
  - `runs a live router judge on a provider that needs no key`: `judgeModel: 'nokey/vendor/judge'`; the route is taken.
  - `runs a live loop judge on a provider that needs no key`: break condition `{ type: 'llm-judge', provider: 'nokey', model: 'vendor/judge' }`.
  - `fails an agent whose provider does not exist`: model `gone/some-model`, error policy skip; the node's `executionError` is ``No provider called `gone`. Add it as an endpoint in Settings.``
  - `fails an agent whose model has no slash`: model `gpt-4o`; `executionError` is `Write the model as provider/model-id.`
- [ ] **Step 3:** Run both test files. Expected: FAIL (module missing; judges refuse for want of a key).
- [ ] **Step 4:** Implement `model-lookup.ts` and the two fields. In the agent executor, the route evaluator and the loop evaluator: an unregistered provider throws `unknownProviderMessage(name)`; the missing-key check becomes `!apiKey && needsApiKey(name)`. In `agent.tsx:47` the missing-key line uses `needsApiKey`.
- [ ] **Step 5:** `grep -rn "=== 'ollama'\|!== 'ollama'" lib/execution lib/node-types` returns nothing.
- [ ] **Step 6:** Run `pnpm test`. Expected: all pass.
- [ ] **Step 7:** Commit: `feat: providers say whether they need a key; an Ollama judge now runs`.

### Task 3: Endpoint storage

**Files:**
- Create: `lib/storage/endpoints.ts`, `tests/lib/storage/endpoints.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Endpoint { name: string; baseUrl: string; defaultModel?: string }
  export const RESERVED_PROVIDER_NAMES = ['openai', 'anthropic', 'google', 'ollama'] as const
  /** null when the name is acceptable; otherwise the message to show under the field */
  export function endpointNameProblem(name: string, otherNames: string[]): string | null
  /** The URL without a trailing slash, or null when it is not an http(s) URL */
  export function normalizeBaseUrl(url: string): string | null
  /** Stored endpoints that are valid. [] on the server, in the demo, and for corrupt storage */
  export function listEndpoints(): Endpoint[]
  /** Replaces the list. Removes the stored key of every endpoint that is no longer in it */
  export function saveEndpoints(endpoints: Endpoint[]): void
  ```
- The list is stored under the localStorage entry `endpoints` as JSON, without keys. A key is stored with `setApiKey(name, key)` / `removeApiKey(name)` from `lib/storage/api-keys.ts`, so `getApiKey(name)` works unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
it.each(['openrouter', 'lm-studio', 'a', 'v2-local'])('accepts the name %s', (n) =>
  expect(endpointNameProblem(n, [])).toBeNull());
it.each(['', 'OpenRouter', '2fast', 'my server', 'a_b', '-x', 'x'.repeat(33), 'openai', 'anthropic', 'google', 'ollama'])(
  'refuses the name %j', (n) => expect(endpointNameProblem(n, [])).toEqual(expect.any(String)));
it('refuses a name another endpoint has', () =>
  expect(endpointNameProblem('local', ['local'])).toEqual(expect.any(String)));

it.each([
  ['https://openrouter.ai/api/v1/', 'https://openrouter.ai/api/v1'],
  ['http://localhost:1234/v1', 'http://localhost:1234/v1'],
  ['  http://localhost:1234/v1  ', 'http://localhost:1234/v1'],
])('normalizes %j', (input, out) => expect(normalizeBaseUrl(input)).toBe(out));
it.each(['', 'localhost:1234', 'ftp://x/v1', 'javascript:alert(1)', 'not a url'])('refuses %j', (u) =>
  expect(normalizeBaseUrl(u)).toBeNull());

it('round-trips a list, default model included');
it('removes the key of an endpoint that was dropped', () => {
  saveEndpoints([{ name: 'local', baseUrl: 'http://localhost:1234/v1' }]);
  setApiKey('local', 'k');
  saveEndpoints([]);
  expect(localStorage.getItem('apiKey_local')).toBeNull();
});
it('never writes a key into the list', /* JSON under "endpoints" has no "apiKey" */);
it.each(['not json', '{}', 'null', '[1, "x", null]'])('returns [] for corrupt storage %j', (raw) => {
  localStorage.setItem('endpoints', raw);
  expect(listEndpoints()).toEqual([]);
});
it('keeps the valid entries of a partly corrupt list', () => {
  localStorage.setItem('endpoints', JSON.stringify([
    { name: 'ok', baseUrl: 'http://localhost:1/v1' },
    { name: 'OpenAI', baseUrl: 'http://x' }, { name: 'bad-url', baseUrl: 'nope' }, { name: 'ok', baseUrl: 'http://dup/v1' },
  ]));
  expect(listEndpoints()).toEqual([{ name: 'ok', baseUrl: 'http://localhost:1/v1' }]);
});
it('is empty in the demo', /* vi.stubEnv NEXT_PUBLIC_DEMO=1 as tests/lib/demo.test.ts does */);
```

- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement. An empty or whitespace `defaultModel` is stored as absent.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: endpoint list in browser storage, with name and URL rules`.

### Task 4: The OpenAI-compatible provider

**Files:**
- Create: `lib/providers/openai-compatible.ts`, `tests/lib/providers/openai-compatible.test.ts`
- Read first: `lib/providers/openai.ts` (the temperature retry and stream handling to mirror), `lib/providers/ollama.ts` (model discovery)

**Interfaces:**
- Produces:
  ```ts
  export const UNREACHABLE_MESSAGE = 'Could not reach the server. A local server has to allow requests from this page (CORS).'
  export class OpenAICompatibleProvider implements ModelProvider {
    constructor(endpoint: { name: string; baseUrl: string }, options?: { fetch?: typeof fetch })
    readonly name: string; readonly baseUrl: string
    models: ModelConfig[]           // starts []
    supportsStreaming = true
    requiresApiKey = false
    pricing = 'unknown' as const
    /** Asks the server for its models, replaces `models`, returns how many. Throws with a message for the user */
    refreshModels(apiKey: string, signal?: AbortSignal): Promise<number>
    // complete, stream, validateApiKey, calculateCost from ModelProvider
  }
  ```
- Uses the `openai` SDK with `baseURL`, `dangerouslyAllowBrowser: true`, the injected `fetch`, and the key `'not-needed'` when `apiKey` is empty.
- Sends `max_tokens` (not `max_completion_tokens`); streaming sends `stream_options: { include_usage: true }`.
- On a 400 response, retry once without `stream_options`; if still 400 and a temperature was sent, retry once without the temperature. A 400 after both is thrown.
- `calculateCost` returns 0. `validateApiKey` returns whether `refreshModels` succeeded.
- A listed model's `ModelConfig`: `id` and `displayName` are the server's ID, `provider` is the endpoint name, prices and `contextWindow` are 0.

- [ ] **Step 1: Write the failing tests** against a fake `fetch` that records requests and answers from a queue:

  - `sends max_tokens, the model ID and the key to {baseUrl}/chat/completions`: URL is `http://localhost:1234/v1/chat/completions`, body has `model: 'vendor/model-x'`, `max_tokens: 100`, no `max_completion_tokens`; header `authorization: Bearer k`.
  - `sends a placeholder key when none is set`: header is `Bearer not-needed`.
  - `asks for usage in the stream and reports it`: body has `stream_options.include_usage === true`; the last chunk carries `usage: { inputTokens: 3, outputTokens: 5, totalTokens: 8 }`.
  - `finishes a stream that carries no usage with zero tokens`: final usage is `{ inputTokens: 0, outputTokens: 0, totalTokens: 0 }`, each field a number.
  - `asks again without stream_options when the server answers 400`: two requests, the second has no `stream_options`, the text arrives.
  - `asks again without a temperature when the server still answers 400`: three requests, the third has neither.
  - `throws the server's message after the retries`.
  - `stops when the signal is aborted`: aborting mid-stream ends the iterator (or rejects with an abort error) and no further request is made.
  - `lists models from {baseUrl}/models`: `{ data: [{ id: 'a' }, { id: 'vendor/b' }] }` → returns 2, `models` has both with `provider` = endpoint name.
  - `keeps an empty list and throws when /models is 404`.
  - `keeps an empty list and throws when /models has another shape` (`{ models: ['a'] }`).
  - `reports an unreachable server`: `fetch` rejects with `TypeError('Failed to fetch')` → `refreshModels` rejects with `UNREACHABLE_MESSAGE`.
  - `costs nothing`: `calculateCost('a', { inputTokens: 1e6, outputTokens: 1e6, totalTokens: 2e6 })` is `0`.

- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement. This file does **not** register anything: registration is Task 5.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: provider for OpenAI-compatible servers`.

### Task 5: The registry follows the stored endpoints

**Files:**
- Create: `lib/providers/endpoint-sync.ts`, `tests/lib/providers/endpoint-sync.test.ts`
- Modify: `lib/providers/registry.ts`, `lib/providers/index.ts`, `tests/lib/providers/registry.test.ts`, `tests/lib/demo.test.ts`

**Interfaces:**
- Consumes: `listEndpoints` (Task 3), `OpenAICompatibleProvider` (Task 4), `getApiKey`.
- Produces:
  ```ts
  // registry.ts
  export function unregisterProvider(name: string): void
  // endpoint-sync.ts
  /** Makes the registry match storage. Returns the names now registered as endpoints */
  export function syncEndpointProviders(): string[]
  ```
- Rules: register an `OpenAICompatibleProvider` for each stored endpoint that has none, or whose registered instance has a different `baseUrl`; unregister `OpenAICompatibleProvider` instances whose name is no longer stored; never register over, or remove, a provider that is not an `OpenAICompatibleProvider`. After registering one, call its `refreshModels(getApiKey(name))` without awaiting and ignore failure.
- `index.ts` re-exports `syncEndpointProviders` and calls it once at the end when `typeof window !== 'undefined'`.

- [ ] **Step 1: Write the failing tests** (stub `fetch` so `refreshModels` settles):
  - `registers a provider for each stored endpoint`: `getProvider('local')` is an `OpenAICompatibleProvider` with that `baseUrl`.
  - `removes the provider of an endpoint that was deleted`.
  - `replaces the provider when the base URL changed`.
  - `leaves built-in providers alone`: after a sync with no endpoints, `openai`, `anthropic`, `google`, `ollama` are still registered and are the same objects.
  - `does not replace a provider that is not an endpoint`: with `localStorage.endpoints` hand-written to contain `openai`, `getProvider('openai')` is unchanged (storage already drops it; this pins the second guard by registering a fake named `local` first and storing an endpoint `local`: the fake stays).
  - `survives a server that cannot be reached`: `fetch` rejects; `syncEndpointProviders()` does not throw and no unhandled rejection is reported.
  - In `tests/lib/demo.test.ts`, under "the demo: below the store": `registers no endpoint, whatever is in browser storage` (store an endpoint, stub the demo variable, `syncEndpointProviders()` returns `[]` and `getProvider(name)` is undefined), and under "outside the demo": `registers a stored endpoint`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Add to `tests/lib/execution/run-path.test.ts`: `runs a live agent and a live judge on a stored endpoint whose model ID has slashes` — store an endpoint `local`, sync, stub `fetch` to answer chat completions, run agent `local/meta-llama/llama-3.1-70b` and a router with `judgeModel: 'local/meta-llama/judge'`; both requests carry the ID after the first slash, cost is 0.
- [ ] **Step 5:** Run `pnpm test`. Expected: all pass.
- [ ] **Step 6:** Commit: `feat: stored endpoints are registered as providers`.

### Task 6: An endpoint can supply the default model

**Files:**
- Modify: `lib/providers/default-model.ts`, `tests/lib/providers/default-model.test.ts`, and the callers of `getPreferredProvider` / `setPreferredProvider` / `isListedModel` (`components/settings/index.tsx`, `lib/node-types/built-in/agent.tsx`, `lib/templates/built-in.ts` — only as far as the types require; the Settings UI is Task 9)

**Interfaces:**
- Consumes: `Endpoint`, `listEndpoints` (Task 3), `formatModel` (Task 1).
- Produces (changed signatures):
  ```ts
  export function resolveDefaultModel(
    hasKey: (provider: HostedProvider) => boolean,
    preferred?: string | null,
    endpoints?: Endpoint[],          // default []
  ): string
  export function getPreferredProvider(): string | null     // any stored name, hosted or endpoint
  export function setPreferredProvider(provider: string | null): void
  export function getDefaultModel(): string                 // passes listEndpoints()
  ```
- Order, from the spec: (1) preferred, if a hosted provider with a key or an endpoint in `endpoints` with a `defaultModel`; (2) first hosted provider with a key; (3) first endpoint with a `defaultModel`, in list order; (4) preferred if hosted, else `DEFAULT_PROVIDER_ORDER[0]`.
- `isListedModel` is removed; its callers use `hasKnownPrice` or `findModelConfig` (Task 2), whichever matches what they were asking.

- [ ] **Step 1: Write the failing tests** (keep the existing ones; `none = () => false`, `local = { name: 'local', baseUrl: 'http://l/v1', defaultModel: 'vendor/m' }`):

```ts
expect(resolveDefaultModel(none, 'local', [local])).toBe('local/vendor/m');
expect(resolveDefaultModel((p) => p === 'openai', 'local', [local])).toBe('local/vendor/m');
expect(resolveDefaultModel((p) => p === 'anthropic', null, [local])).toBe(defaultModelFor('anthropic'));
expect(resolveDefaultModel(none, null, [local])).toBe('local/vendor/m');
expect(resolveDefaultModel(none, null, [{ name: 'first', baseUrl: 'http://f/v1' }, local])).toBe('local/vendor/m');
expect(resolveDefaultModel(none, 'gone', [])).toBe(defaultModelFor('openai'));          // removed endpoint
expect(resolveDefaultModel(none, 'local', [{ ...local, defaultModel: undefined }])).toBe(defaultModelFor('openai'));
expect(resolveDefaultModel(none, 'google', [])).toBe(defaultModelFor('google'));        // label only
```
  And: `keeps a preference for an endpoint that is gone` — `setPreferredProvider('gone')`, then `getPreferredProvider()` is `'gone'`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement; fix the callers so `pnpm typecheck` passes (Settings keeps its three options for now, storing the string).
- [ ] **Step 4:** Run `pnpm test`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat: an endpoint with a default model can be the default`.

### Task 7: The live summary says "price not known" and names unknown providers

**Files:**
- Modify: `lib/execution/live-summary.ts`, `components/live-confirm-dialog.tsx`, the live-summary test file (find with `grep -rl summarizeLive tests`)

**Interfaces:**
- Consumes: `parseModel`, `findModelConfig`, `hasKnownPrice`, `needsApiKey`, `getProvider`, `unknownProviderMessage`.
- Produces: on `LiveModelUse`, `listed` is replaced by
  ```ts
  /** The app has a price for it. False for an endpoint model and for one the provider's list lacks */
  priced: boolean;
  /** A provider of that name is registered */
  providerKnown: boolean;
  ```
  and on `LiveSummary`: `unknownProviders: string[]`. `missingKeys` holds only known providers that need a key and have none. `inputPricePerMillion` / `outputPricePerMillion` are `null` whenever `priced` is false. `hasKey` is true for a provider that needs none.

- [ ] **Step 1: Write the failing tests** (register fakes as in Task 2):
  - an endpoint-style model (`pricing: 'unknown'`, listed by the server): `priced: false`, prices `null`, `hasKey: true`, not in `missingKeys`.
  - a typed model on a hosted provider: `priced: false`, `providerKnown: true`.
  - a free provider's unlisted model: `priced: true`, prices `0`.
  - `gone/some-model`: `providerKnown: false`, `unknownProviders` is `['gone']`, `missingKeys` does not contain `gone`.
  - `displayName` for `local/meta-llama/llama-3.1-70b` is `meta-llama/llama-3.1-70b`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the summary. In the dialog: an unpriced model shows `price not known` where the price goes; the "may have been retired" wording is deleted; each unknown provider is listed with the missing keys, using `unknownProviderMessage`; `'local, free'` is shown for a provider whose `pricing` is `'free'`, not for the name `ollama`.
- [ ] **Step 4:** Run `pnpm test`. Expected: all pass. `grep -rn "retired" components lib` returns nothing about models.
- [ ] **Step 5:** Commit: `feat: the live warning says when a price is not known`.

### Task 8: One model picker, used in four places

**Files:**
- Create: `lib/providers/model-picker.ts`, `tests/lib/providers/model-picker.test.ts`, `components/model-picker.tsx`
- Modify: `lib/node-types/built-in/agent.tsx:58-76`, `components/properties/router-properties.tsx` (the judge-model selects), `components/properties/loop-properties.tsx:182-208`, `components/toolbar/compare-controls.tsx:73-90`

**Interfaces:**
- Consumes: Tasks 1, 2 and 5 (`getAllModels` already returns endpoint models once they are registered).
- Produces:
  ```ts
  // lib/providers/model-picker.ts
  export interface ModelSuggestion { value: string; label: string }       // value is "provider/id"
  export interface ModelSuggestionGroup { provider: string; models: ModelSuggestion[] }
  /** Every registered provider's listed models, grouped; one provider only when `onlyProvider` is given */
  export function modelSuggestions(onlyProvider?: string): ModelSuggestionGroup[]
  export type ModelNote = { kind: 'warning' | 'info'; text: string } | null
  /** The one line under the field. First match wins: malformed, unknown provider, missing key, unpriced */
  export function modelNote(model: string, hasKey: (provider: string) => boolean): ModelNote
  /** What a pill or a compact label shows: the listed display name, else the ID, else the string */
  export function modelLabel(model: string): string

  // components/model-picker.tsx
  export function ModelPicker(props: {
    value: string; onChange: (model: string) => void;
    ariaLabel: string; compact?: boolean; disabled?: boolean;
    /** Suggest one provider's models and read/write the bare ID (the endpoint card's default-model field) */
    onlyProvider?: string;
  }): JSX.Element
  ```
- The missing-key text is the sentence `agent.tsx` shows today, moved into `modelNote` unchanged. A provider that needs no key never gets it.

- [ ] **Step 1: Write the failing tests** for the pure functions:
  - `modelNote('gpt-4o', any)` → `{ kind: 'warning', text: 'Write the model as provider/model-id.' }`; same for `'openai/'` and `''`.
  - `modelNote('gone/x', any)` → warning with the unknown-provider message for `gone`.
  - a hosted fake without a key, listed model → warning, the existing missing-key text.
  - a hosted fake with a key, unlisted model → `{ kind: 'info', text: 'No price is known for this model, so its cost shows as $0.' }`.
  - an endpoint-style fake (`requiresApiKey: false`, `pricing: 'unknown'`), listed model → the same info note; never the missing-key note.
  - a free fake, unlisted model → `null`. A hosted fake with a key, listed model → `null`.
  - `modelSuggestions()` groups by provider with `value` `provider/id`, and `modelSuggestions('local')` has that one group; an ID with slashes is kept whole.
  - `modelLabel`: listed → display name; `local/vendor/m` unlisted → `vendor/m`; `no-slash` → `no-slash`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `model-picker.ts`; run; expected PASS.
- [ ] **Step 4:** Build `ModelPicker`: a `field` text input with a grouped suggestion list filtered by what is typed, and the note under it (`text-warning` for a warning, `text-muted-foreground` for info). The value is committed on pick, on Enter and on blur; Escape closes the list and restores the last committed value. A native `<datalist>` is acceptable only if it is legible in the dark theme in Chrome; otherwise a small popover list with arrow-key navigation, `role="combobox"` / `role="listbox"`. In `compact` form the note is the input's `title`, not a line below.
- [ ] **Step 5:** Replace the four selects. Agent panel: the fixed-temperature note stays, driven by `findModelConfig(model)?.fixedTemperature`. Loop panel: write `provider` and `id` from `parseModel`, and keep the previous condition when the typed string is malformed. Compare: the pill label is `modelLabel(model)`; `displayName` in `compareProviders` is set from it; the Shadow Test lock still picks an Ollama model and locks the first pill.
- [ ] **Step 6:** Run `pnpm typecheck && pnpm lint && pnpm test`. Expected: all pass.
- [ ] **Step 7: Check in the browser** (dev server on port 3000): in an agent's panel type `openai/some-new-model` → the info note; type `nobody/x` → the warning; type `gpt-4o` → the form warning; pick a suggestion → no note (or the missing-key note). Undo (Cmd-Z outside the field) restores the previous model in one step. Do the same for a router judge, a loop judge and a Compare pill.
- [ ] **Step 8:** Commit: `feat: type any model ID in the agent, judge and Compare model fields`.

### Task 9: Endpoints in Settings

**Files:**
- Create: `components/settings/endpoint-config.tsx`
- Modify: `components/settings/index.tsx`

**Interfaces:**
- Consumes: `Endpoint`, `listEndpoints`, `saveEndpoints`, `endpointNameProblem`, `normalizeBaseUrl` (Task 3); `OpenAICompatibleProvider.refreshModels` (Task 4); `syncEndpointProviders` (Task 5); `ModelPicker` with `onlyProvider` (Task 8); `getPreferredProvider` / `setPreferredProvider` (Task 6); `getApiKey` / `setApiKey` / `removeApiKey`.
- Produces: nothing other tasks use.

- [ ] **Step 1:** Add the section "OpenAI-compatible endpoints" below the provider cards: one card per endpoint with Name, Base URL, API key (optional), Default model (optional), **Test** and **Remove**; an **Add endpoint** button appends an empty card. Name is editable only on a card that has not been saved. Each field's problem is shown under it (`endpointNameProblem`; "Enter an http or https URL." for a bad base URL). The cards are local state until Save, like the keys.
- [ ] **Step 2:** **Test** builds a throwaway `OpenAICompatibleProvider` from the card's current values and calls `refreshModels(key)`: success shows "Connected: N models"; failure shows the thrown message. It saves nothing.
- [ ] **Step 3:** **Save** is refused (button disabled) while any card is invalid. On save: `saveEndpoints(list)`, set or remove each endpoint's key, then `syncEndpointProviders()`. Cancel discards the cards.
- [ ] **Step 4:** The "Default model" select lists the three hosted providers and every endpoint card that has a default model (label `name: default-model-id`), from the cards as they are now, and stores the name. A stored preference that matches no option is shown as "Automatic" without being cleared unless the user picks something.
- [ ] **Step 5:** Run `pnpm typecheck && pnpm lint && pnpm test`. Expected: all pass.
- [ ] **Step 6: Check in the browser** with a local fake server (a 30-line Node script in the scratchpad that answers `/v1/models` and `/v1/chat/completions` with permissive CORS headers, and a second port without them):
  - add `local` → Test reports the model count → Save → reload → the endpoint is still there and its models are suggested in an agent's picker;
  - run a live agent on `local/<id>`: it completes, cost $0, and the live dialog says `price not known`;
  - add the no-CORS port → Test shows the unreachable message;
  - names `OpenAI`, `ollama`, a duplicate → message under the field and Save disabled;
  - set a default model on `local`, choose it as the default, drop a new agent → it starts with `local/<id>`;
  - remove `local` → Save → the agent's picker shows the unknown-provider warning; `localStorage.apiKey_local` is gone;
  - run two endpoints side by side in Compare.
- [ ] **Step 7:** Commit: `feat: add OpenAI-compatible endpoints in Settings`.

### Task 10: Refresh the built-in model list

**Files:**
- Modify: `lib/providers/pricing.ts`, `tests/lib/providers/pricing.test.ts`, `lib/store/workflow-store.ts:129` (Compare defaults), any test that names a removed or re-defaulted model

- [ ] **Step 1:** Read the three pricing pages named in the header of `pricing.ts`, and each provider's models and deprecations pages. Work from those pages, not from memory. For Anthropic use the `mcp__plugin_claude-platform_docs__*` tools (load the `claude-api` skill first). Record for every listed entry: still served? price? context window? And the current generation's models.
- [ ] **Step 2:** Apply the spec's rule: remove an entry only when the provider no longer serves it; keep a still-served older entry with its price; add the current generation; `isDefault` goes to the least expensive **current** model of each provider (exactly one per hosted provider). Update `fixedTemperature` only where the provider's page says so. Update the "last checked" date in the header to December 2026 with the day.
- [ ] **Step 3:** If a page cannot be read or does not settle an entry, leave that entry as it is and list it in the commit body and the final report. Do not guess an ID or a price.
- [ ] **Step 4:** Point the Compare defaults at models that are still listed. Update tests that name changed models; `pricing.test.ts` asserts one `isDefault` per hosted provider (add the assertion if absent).
- [ ] **Step 5:** Run `pnpm test`. Expected: all pass.
- [ ] **Step 6:** Commit: `chore: built-in model list checked against the providers' pages`, with what was added, removed and left unverified in the body.

### Task 11: Docs

**Files:**
- Modify: `docs/guide/api-keys.md`, `docs/guide/nodes.md`, `docs/guide/compare.md`, `README.md`, `CLAUDE.md`, `docs/TESTING_GUIDE.md`

- [ ] **Step 1:** `docs/guide/api-keys.md`: a section "OpenAI-compatible endpoints": what an endpoint is; the name rules and that the name is the prefix in model strings and cannot be changed later; what to enter for OpenRouter (`https://openrouter.ai/api/v1`, key needed), LM Studio (`http://localhost:1234/v1`, no key) and vLLM (`http://localhost:8000/v1`); that a local server has to allow cross-origin requests, with the Test message quoted; that cost shows as $0 because no price is known; setting an endpoint's default model and choosing it as the default; that endpoints are kept in this browser and are not part of an exported workflow, so the same name has to be added on another machine.
- [ ] **Step 2:** `docs/guide/nodes.md` (agent, router judge, loop judge) and `docs/guide/compare.md`: any model ID can be typed as `provider/model-id`; what the three notes mean. Link to `api-keys.md#openai-compatible-endpoints` by file name.
- [ ] **Step 3:** `README.md`: add the feature to the list; remove this item from the roadmap line it sits on; update model names changed in Task 10.
- [ ] **Step 4:** `CLAUDE.md`: Provider System (the two optional `ModelProvider` fields, `model-id.ts`, `model-lookup.ts`, the compatible provider, endpoint sync), Supported Providers (Task 10's list, plus endpoints), Default model (the new order), Adding a New Provider (set `requiresApiKey` / `pricing` instead of adding a name check), Demo build (no endpoints are listed or registered), the `lib/` tree, and the model names under "High costs".
- [ ] **Step 5:** `docs/TESTING_GUIDE.md`: a manual scenario with a local server, following Task 9 Step 6.
- [ ] **Step 6:** Run `pnpm test tests/lib/docs`. Expected: PASS (guide list and links).
- [ ] **Step 7:** Commit: `docs: custom model IDs and OpenAI-compatible endpoints`.

### Task 12: Whole-branch verification

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test`. Expected: all pass.
- [ ] **Step 2:** `pnpm build` with the dev server stopped (they share `.next`), then restart the dev server. Expected: build succeeds.
- [ ] **Step 3:** `NEXT_PUBLIC_DEMO=1 pnpm build` in a scratch copy of the repo, not the working tree. Expected: succeeds.
- [ ] **Step 4:** In the browser: load each of two built-in templates and run them in mock (nothing about endpoints appears, runs complete); open a workflow saved before this branch and confirm its models show without a warning; open History and confirm old runs and the trend chart render.
- [ ] **Step 5:** Report what was checked and what was not (no real OpenRouter, LM Studio or vLLM server unless one is available).
