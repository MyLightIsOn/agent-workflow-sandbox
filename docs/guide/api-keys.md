# API keys

> **On the demo site:** there is no Settings button and no key is used, because every agent runs in mock mode. See [the demo site](canvas.md#the-demo-site).

To run live LLM calls, click the **Settings** button in the toolbar (the row that also contains Run, Export JSON, and Import JSON). Enter your API keys for any providers you want to use:

| Provider | Where to get a key |
|---|---|
| OpenAI | https://platform.openai.com/api-keys |
| Anthropic | https://console.anthropic.com/settings/keys |
| Google AI | https://aistudio.google.com/app/apikeys |
| Ollama | No key needed, run Ollama locally and it is auto-detected |

Keys are stored in your browser's `localStorage`. They are never sent anywhere except to the respective provider's API. **Test** checks a key against the provider (this makes a small API call). Saving with a field emptied removes that key.

Alternatively, copy `.env.example` to `.env.local`, fill in the keys you want, and restart the dev server. The variable names must match exactly:

| Variable | Used for |
|---|---|
| `NEXT_PUBLIC_OPENAI_API_KEY` | OpenAI |
| `NEXT_PUBLIC_ANTHROPIC_API_KEY` | Anthropic |
| `NEXT_PUBLIC_GOOGLE_API_KEY` | Google AI |
| `NEXT_PUBLIC_OLLAMA_BASE_URL` | Ollama (optional) |
| `BRAVE_API_KEY` | Web Search tool (server-side) |

The LLM keys need the `NEXT_PUBLIC_` prefix; `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` on their own are ignored. A key set in `.env.local` takes priority over Settings and locks that field there; Settings shows it as "From .env" and it can still be tested. Because of the prefix these keys are built into the browser bundle, so only use `.env.local` keys on your own machine. Empty values and template placeholders such as `sk-...` are treated as not set.

To use live mode, open any Agent node's properties panel and switch **Mode** from Mock to Live.
