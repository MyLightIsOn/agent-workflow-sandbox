# lib/providers

The application supports multiple LLM providers through a unified abstraction layer:

## Files

```
lib/providers/
    model-id.ts         # parseModel / formatModel
    model-lookup.ts     # What the registry knows about a model string (key needed, price known, fixed temperature)
    model-picker.ts     # Suggestions, the note under the model field, and when typed text is committed (draftAction)
    temperature.ts      # withTemperature: OpenAI and Anthropic ask again without a temperature the model rejects
    openai-compatible.ts  # Provider for one user-added endpoint
    endpoint-sync.ts    # Keeps the registry in step with stored endpoints
    default-model.ts    # Which model templates and new agents start with
```

## Provider Architecture
- **Base Interface** (`lib/providers/base.ts`): Defines common methods for all providers
  - `complete()`: Non-streaming completion
  - `stream()`: Streaming completion (returns `AsyncIterator<StreamChunk>`)
  - `validateApiKey()`: Validates API key
  - `calculateCost()`: Cost from token usage; returns 0 for a model that is not in the pricing table
  - `CompletionParams.signal`: `AbortSignal` that every provider passes to its SDK or `fetch` call
  - `requiresApiKey` (optional): `false` for Ollama and endpoints; unset means true. Use it (through `needsApiKey`), never a provider-name check
  - `pricing` (optional): `'listed'` (a model has a price when it is in `models`; the default), `'free'` (Ollama) or `'unknown'` (endpoints)
- **Model strings** (`lib/providers/model-id.ts`): `provider/model-id`, split by `parseModel` on the first slash only, so an ID may contain slashes; `formatModel` is the inverse. Never `split('/')` a model string
- **Lookup** (`lib/providers/model-lookup.ts`): `needsApiKey`, `findModelConfig`, `hasKnownPrice` and the unknown-provider message, all from the registry. Whether a model is priced is `hasKnownPrice`, not whether it is listed
- **Registry** (`lib/providers/registry.ts`): Centralized provider lookup by name. Endpoints are added and removed at run time (`registerProvider` / `unregisterProvider`)
- **Pricing** (`lib/providers/pricing.ts`): The built-in models and their prices

## Supported Providers
1. **OpenAI** (4 models): gpt-6.3-astra, gpt-6.2-sol, gpt-6.1-terra, gpt-6-luna (default)
2. **Anthropic** (7 models): claude-fable-5-2, claude-opus-5-6, claude-sonnet-5-6, claude-haiku-5-5 (default), claude-opus-4-6, claude-sonnet-4-6, claude-haiku-4-5-20251001
3. **Google AI** (4 models): gemini-4-carbon, gemini-4-neon, gemini-helium, gemini-3.5-flash-lite (default)
4. **Ollama** (local models): Dynamic model discovery, no API key required
5. **OpenAI-compatible endpoints** (added by the user in Settings): any number, each registered as a provider under its own name

The listed models are suggestions: any ID can be typed for a registered provider. An unlisted model runs and costs $0 as far as the app knows.

The model field (`components/model-picker.tsx`) commits typed text on Enter or blur. When a press caused the blur, it commits as that press's click arrives, before the clicked control handles it (`lib/press.ts`): committing on pointer-down moved the control from under the pointer and the click was lost, and committing after the click would let Run or Save act on the old model.

## OpenAI-compatible endpoints
- An endpoint is `{ name, baseUrl, defaultModel? }` in localStorage (`lib/storage/endpoints.ts`); its key is stored with the other keys under its name (`getApiKey(name)`). The name is the model prefix and is fixed once saved. The list is per browser and is not part of an exported workflow
- `lib/providers/openai-compatible.ts`: one `OpenAICompatibleProvider` per endpoint, using the `openai` SDK with a `baseURL`. Sends `max_tokens`; on a 400 retries without `stream_options`, then without the temperature; removes the SDK's `x-stainless-*` headers (CORS preflights); redacts the key (of 8 characters or more) and base URL from the server's error text. `models` comes from the server's `/models` list, and a failure to fetch it leaves typing to work
- `lib/providers/endpoint-sync.ts`: `syncEndpointProviders()` makes the registry match storage and leaves built-in providers alone. It runs when `lib/providers` is first imported in the browser, when Settings is saved, and when another tab changes the endpoints or a key (`watchEndpointStorage`, a `storage` listener that `lib/providers/index.ts` adds once, never in the demo)
- A saved key applies only while the base URL's origin is unchanged (`applicableKey` in `lib/settings/endpoint-form.ts`)

## Default model
One model per hosted provider is marked `isDefault` in `lib/providers/pricing.ts` (the inexpensive one). An endpoint the user added may name a default model too (`Endpoint.defaultModel`). `lib/providers/default-model.ts` picks the default for the user, in this order: the provider chosen in Settings, if it is a hosted provider with a key or an endpoint with a default model; the first hosted provider with a key (OpenAI, Anthropic, Google); the first endpoint with a default model; and with none of those, the chosen hosted provider or OpenAI, as a label only. A stored choice that is not usable (a removed endpoint) is skipped, not erased; Settings shows it as an option of its own until the user picks another (`shownPreference`). Built-in templates take that model as an argument (`buildWorkflow(model)`), and a new agent dropped on the canvas gets it too. Nothing rewrites the model of a saved template or an imported workflow.

## Adding a New Provider
1. Create provider class implementing the `ModelProvider` interface in `lib/providers/your-provider.ts`
2. Implement `complete()`, `stream()`, `validateApiKey()` and `calculateCost()`, passing `params.signal` through
3. Add pricing info to `lib/providers/pricing.ts`. Set `requiresApiKey: false` if it needs no key, and `pricing` if its prices are not listed, instead of adding a provider-name check
4. Register in `lib/providers/index.ts` with `registerProvider()`
5. The model picker suggests its `models` by itself. Mark one `isDefault`, and add the provider to `DEFAULT_PROVIDER_ORDER` if templates should be able to default to it. Add its name to `RESERVED_PROVIDER_NAMES` (`lib/storage/endpoints.ts`)

A server that speaks the OpenAI chat API needs no code: the user adds it as an endpoint.
