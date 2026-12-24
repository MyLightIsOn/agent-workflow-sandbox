# Custom model IDs and OpenAI-compatible endpoints

Roadmap issue #4.

## Intent

The models a workflow can use are a list fixed in code (`lib/providers/pricing.ts`). It goes out of date with every provider release, and there is no way to reach OpenRouter, LM Studio, vLLM or any other server that speaks the OpenAI chat API. A developer should be able to run any model they have access to, and put several such servers side by side in Compare, without a code change.

## Goals

- Any model ID can be typed wherever a model is chosen: the agent panel, the router's judge model, the loop's judge model, and the Compare pills. The built-in models are still offered as suggestions.
- The user can add several OpenAI-compatible endpoints in Settings, each with a name, a base URL and an optional key, and use them at the same time.
- A model ID that contains slashes (`meta-llama/llama-3.1-70b`) works everywhere.
- An endpoint can supply the default model, so someone who only uses a local server or OpenRouter gets their own model in new agents and templates, not an OpenAI one they have no key for.
- A model the app has no price for runs, shows a cost of $0, and is described neutrally, not as a problem.
- The built-in model list is checked against the providers' own pages.
- The user guide, README and `CLAUDE.md` describe all of this.

## Non-goals

- Prices for custom models (no per-endpoint price table, no price lookup from OpenRouter).
- Endpoints configured from environment variables.
- Sending calls through the server (roadmap #13). Calls go from the browser, as they do today.
- Sharing endpoints between browsers, or carrying them inside an exported workflow.
- Endpoints that are not OpenAI-compatible.
- Changing the Ollama provider, beyond what the shared changes below touch.

## Anti-goals

- An existing saved workflow, saved template or stored run that stops loading or running.
- A key or base URL written into a workflow file, a run in History, or a URL.
- The demo build calling any endpoint, or showing a way to add one.
- A typed ID silently sent to a different provider than the one shown.

## Constraints

- Model strings stay `provider/model-id`. They are stored in workflows (IndexedDB, exported JSON), templates and runs (SQLite), and the Compare state.
- Calls are made from the browser, so a local server has to allow cross-origin requests. The app cannot fix that; the docs and the Test result must say so.
- The demo build's rules (`CLAUDE.md`, "Demo build") apply: a new way to call a model needs a rule and a test in `tests/lib/demo.test.ts`.
- One dark theme, semantic colour tokens, `field` for inputs.

## Approaches

1. **Each endpoint is its own provider (chosen).** One `OpenAICompatibleProvider` class, one instance per endpoint, registered in the provider registry under the endpoint's name. A model is saved as `openrouter/meta-llama/llama-3.1-70b`, the shape used today. The executor, both judges, Compare, cost tracking and the missing-key checks already look a provider up by name, so they need no knowledge of endpoints. Cost: the registry becomes dynamic.
2. One "compatible" provider with the endpoint inside the model ID (`compatible/openrouter/meta-llama/...`). The registry stays static, but every place that shows or checks a provider needs a special case, and key lookup is no longer by provider name.
3. Reuse the OpenAI provider and pass a base URL with each call. Least new provider code, but every call site has to resolve the endpoint, and OpenAI-specific behaviour leaks into servers that do not share it.

Lawrence chose 1, and chose several endpoints over a single one, for the flexibility in Compare.

## Design

### Model strings

- One parser, `parseModel(model)` in `lib/providers/model-id.ts`, returns `{ provider, id }` split on the **first** slash, or null when there is no slash or either part is empty. `formatModel(provider, id)` is its inverse. Every `split('/')` on a model string is replaced by it: the agent executor, the route evaluator, the live summary, the default-model helpers, the model-calls panel, the loop and router panels, and the History trend chart (which should show the ID without its provider, not the last path segment).
- The loop's break condition keeps its two fields (`provider`, `model`); the panel reads and writes them through the same helpers.

### Endpoints

- An endpoint is `{ name, baseUrl, apiKey?, defaultModel? }`.
  - `name` is the provider name in model strings: lowercase letters, digits and hyphens, starting with a letter, at most 32 characters. It cannot be `openai`, `anthropic`, `google`, `ollama` or another endpoint's name. It is fixed once created (to rename, delete and add again), so a saved workflow never points at a name that changed under it.
  - `baseUrl` is what an OpenAI client takes, normally ending in `/v1` (`https://openrouter.ai/api/v1`, `http://localhost:1234/v1`). `http` and `https` only. A trailing slash is removed.
  - `apiKey` is optional: a local server usually needs none.
  - `defaultModel` is optional: a model ID on that server (slashes allowed), with no provider prefix. See "Default model" below.
- Stored in localStorage by `lib/storage/endpoints.ts`: the list without keys under one entry, and each key where provider keys already live (`apiKey_<name>`), so `getApiKey(name)` works unchanged. Deleting an endpoint removes its key. In the demo the list is always empty.
- `lib/providers/openai-compatible.ts` implements `ModelProvider` with the `openai` SDK and a `baseURL`:
  - It sends `max_tokens`, not `max_completion_tokens`, and asks for usage in the stream. A server that rejects `stream_options` or a temperature with a 400 is asked again without it (the OpenAI provider already does this for temperature).
  - When no key is set it sends a placeholder key, since the SDK requires a value.
  - `calculateCost` returns 0.
  - No model on an endpoint has a known price, whether the server listed it or the user typed it. The provider says so (`pricing: 'unknown'` on `ModelProvider`, next to `'listed'` for the hosted providers and `'free'` for Ollama), and the picker and the live summary go by "has a price", not by "is in the list". So an OpenRouter model reads "price not known" both ways, never "$0.00". Ollama's models stay priced at 0: they are free.
  - `validateApiKey` lists the server's models. The Test button in Settings reports the count, or the error. A network failure is reported as "could not reach the server; a local server has to allow requests from this page (CORS)".
  - Its `models` are filled from the server's model list when it has one (as the Ollama provider does), at registration and on Test. Failure leaves the list empty and is not an error: typing still works.
- `ModelProvider` gains an optional `requiresApiKey` (false for Ollama and for an endpoint; unset means true). The agent executor, the route evaluator, the loop evaluator, the live summary and the agent panel use it in place of their `=== 'ollama'` checks. The route and loop evaluators refuse an Ollama judge today for want of a key; this fixes that as a side effect.
- `syncEndpointProviders()` makes the registry match storage: it registers a provider for each stored endpoint and removes the ones that are gone. It runs when the provider index is first imported in the browser and when Settings is saved. Built-in providers cannot be removed or replaced by it.

### Choosing a model

- One component, `ModelPicker`, replaces the four `<select>`s. It is a text field with suggestions: the built-in models and whatever each endpoint and Ollama have listed, grouped by provider, filtered as the user types. Picking a suggestion sets `provider/id`. Typing anything of the form `provider/id` where the provider exists is accepted as it is.
- Under the field, at most one line:
  - provider not known (no such built-in provider or endpoint): a warning, "No provider called `x`. Add it as an endpoint in Settings."
  - no slash, or an empty ID: a warning that says the expected form.
  - known provider, model not in its list: muted text, "No price is known for this model, so its cost shows as $0."
  - the existing "No API key" line stays, and is not shown for a provider that needs none.
- The Compare pills use the same picker in a compact form; the pill's label is the model's display name when listed, otherwise its ID. The Shadow Test lock keeps its meaning (first pill locked to an Ollama model).
- The live confirmation dialog lists an unpriced model with "price not known" in place of a price, and no longer says it may have been retired. A model whose provider does not exist is listed as a problem, with the missing keys.
- A fixed-temperature note is shown only for built-in models that have the flag, as today.

### Default model

Today the default for a new agent and for built-in templates comes only from OpenAI, Anthropic or Google (`DEFAULT_PROVIDER_ORDER` in `lib/providers/default-model.ts`). Lawrence chose to let an endpoint supply it.

- An endpoint is a candidate only when it has a `defaultModel`. The app cannot guess one: a server's list has no "inexpensive" marker.
- The "Default model" choice in Settings lists the three hosted providers and every endpoint that has a default model. The preference is stored as the provider name, as today.
- `resolveDefaultModel` in order:
  1. the preferred provider, if it is usable: a hosted provider with a key, or an endpoint that still exists and has a default model;
  2. the first hosted provider with a key, in `DEFAULT_PROVIDER_ORDER`;
  3. the first endpoint with a default model, in the order the endpoints were added;
  4. with none of those: the preferred hosted provider, or the first in the order, as a label only (agents start in mock).
- A preference that names an endpoint which was removed, or whose default model was cleared, is ignored, not deleted: adding the endpoint back restores it.
- Nothing rewrites the model of a saved workflow or template, as today. The Compare defaults in the store stay built-in models.
- In the demo there are no endpoints, so the default is unchanged.

### Settings

- A section "OpenAI-compatible endpoints" below the provider cards: one card per endpoint (name, base URL, optional key, optional default model, Test, Remove) and an "Add endpoint" button. The default-model field is the model picker's text field limited to that endpoint, so models the server listed are suggested and any ID can be typed. A new card has its name editable until it is saved. Validation messages appear under the field; Save is refused while a card is invalid.
- Removing an endpoint that the workflow on the canvas uses is allowed; the pickers then show the "no provider" warning.

### Built-in list

- Check every entry in `pricing.ts` against the three pricing pages named in its header: IDs still served, prices, context windows, and whether a newer generation has replaced what is listed. The OpenAI entries were replaced on 2026-12-22 (#58); the Anthropic and Google entries have not been touched as recently and are the ones to look at hardest. Keep one inexpensive `isDefault` model per provider. Update the date in the header, the Compare defaults in the store, and the model names in `CLAUDE.md` and the guide.
- The rule: remove an entry only when the provider no longer serves it; keep one that is still served, with its price, even if a newer generation exists, so a saved workflow that names it keeps its cost; add the current generation; `isDefault` goes to the least expensive current model of each provider.
- Use the providers' documentation for this, not memory.

### Demo build

- `listEndpoints()` returns nothing, `syncEndpointProviders()` registers nothing, and Settings is already closed. A workflow that names an endpoint runs in mock like any other. Add these to `tests/lib/demo.test.ts` and to the "Demo build" paragraph in `CLAUDE.md`.

### Tests

- `parseModel` / `formatModel`: slashes in the ID, missing parts.
- Endpoint storage: name rules, reserved names, duplicate names, key removed with the endpoint.
- Registry sync: add, remove, built-ins untouched.
- The compatible provider against a fake `fetch`: request shape, the retry without `stream_options` / temperature, no key, streaming usage, abort.
- `tests/lib/execution/run-path.test.ts`: a live agent and a live judge on an endpoint whose model ID has slashes; a provider that needs no key runs without one.
- Live summary: unpriced model, unknown provider.
- Default model: each step of the order above; an endpoint preferred and usable; a preference for a removed endpoint falls through; an ID with slashes comes out as `name/vendor/model`.
- Demo rules above.

### Docs

- `docs/guide/api-keys.md`: a section on endpoints (what to enter for OpenRouter, LM Studio and vLLM; the CORS note; setting an endpoint's default model and choosing it as the default; that endpoints are per browser and not part of an exported workflow).
- `docs/guide/nodes.md` and `docs/guide/compare.md`: typing a model ID.
- `README.md`: the feature list, and roadmap line "First ten minutes" loses this item.
- `CLAUDE.md`: Provider System, Default model, Adding a New Provider, Supported Providers, Demo build, the `lib/` tree.
- `docs/TESTING_GUIDE.md`: a manual scenario with a local server.

## Left to the builder

- The picker's exact markup and keyboard behaviour (a native `<datalist>` is acceptable if it reads well in the dark theme; otherwise a small popover list).
- Layout of the endpoint cards.
- Where `syncEndpointProviders()` is first called, as long as an endpoint saved in an earlier session is usable on the first run after a reload.
- Wording of messages, within the meanings above.

## Calls made without asking (Claude's, not Lawrence's)

- Endpoint names are fixed after creation.
- Keys for endpoints live with the other keys in localStorage; no environment variables.
- `max_tokens` is sent to compatible servers, with retries for parameters a server rejects.
- `requiresApiKey` replaces the Ollama special cases.
- Unknown-provider and malformed IDs are warnings in the picker; an unpriced model is plain information.
- Every endpoint model is "price not known", listed or typed.
- Built-in list: only drop what is no longer served; default to the least expensive current model.
- Default model: with no preference set, a hosted provider with a key still comes before an endpoint; an endpoint is picked automatically only when no hosted provider has a key.
- A default-model preference for an endpoint that has gone is ignored, not cleared.
