# API keys

> **On the demo site:** there is no Settings button and no key is used, because every agent runs in mock mode. See [the demo site](canvas.md#the-demo-site).

To run live LLM calls, click the **Settings** button in the toolbar (the row that also contains Run, Export JSON, and Import JSON). Enter your API keys for any providers you want to use:

| Provider | Where to get a key |
|---|---|
| OpenAI | https://platform.openai.com/api-keys |
| Anthropic | https://console.anthropic.com/settings/keys |
| Google AI | https://aistudio.google.com/app/apikeys |
| Ollama | No key needed, run Ollama locally and it is auto-detected |

![Settings with a key field and Test button for each provider](images/settings.png)

To use any other server that speaks the OpenAI chat API, add it under [OpenAI-compatible endpoints](#openai-compatible-endpoints).

Keys are stored in your browser's `localStorage`. They are never sent anywhere except to the provider they belong to (for an endpoint, the server at its base URL). **Test** checks a key against the provider (this makes a small API call). Saving with a field emptied removes that key.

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

## OpenAI-compatible endpoints

An endpoint is a server that speaks the OpenAI chat API, such as OpenRouter, LM Studio or vLLM. You can add several and use them at the same time. Under **OpenAI-compatible endpoints** in Settings, click **Add endpoint**, fill in the card and click **Save**.

| Field | What to enter |
|---|---|
| Name | Your name for the endpoint. It is the prefix in model strings: an endpoint named `openrouter` gives models such as `openrouter/meta-llama/llama-3.1-70b` |
| Base URL | What an OpenAI client takes, usually ending in `/v1`. `http` or `https`, with no username, password, `?` or `#` |
| API key (optional) | Only if the server needs one |
| Default model (optional) | A model ID on that server, without the endpoint's name |

![A new endpoint card filled in with a name and base URL](images/settings-endpoint.png)

A name is up to 32 lowercase letters, digits and hyphens, starting with a letter. It cannot be `openai`, `anthropic`, `google`, `ollama` or the name of another endpoint. It cannot be changed once saved: to rename an endpoint, remove it and add it again, then change the models that used the old name.

Common servers:

| Server | Base URL | Key |
|---|---|---|
| OpenRouter | `https://openrouter.ai/api/v1` | Needed |
| LM Studio | `http://localhost:1234/v1` | None |
| vLLM | `http://localhost:8000/v1` | None |

Change the port or add a key if your server is set up differently.

**Test** asks the server for its list of models and reports how many there are. It saves nothing. Some servers list their models without a key, so a successful test does not prove that the key is right. Once an endpoint is saved, its models are suggested in the model fields. A server without a model list still works: type the model ID.

### Local servers and CORS

Calls go from your browser straight to the server, so a local server has to allow cross-origin requests from the app's page (CORS). Turn that on in the server's settings. If it is off, or the server is not running, Test and runs report:

> Could not reach the server. A local server has to allow requests from this page (CORS).

### Cost

The app has no prices for models on an endpoint. Their cost shows as $0, and the warning before agents go live says `price not known`. The server may still charge you.

### Default model

To start new agents and built-in templates on an endpoint, give the endpoint a **Default model**. It then appears in the **Default model** list in Settings, where you can choose it. If you later remove the endpoint you chose, the list shows it as `name: endpoint not available` until you choose something else. With no choice made, an endpoint is used only when none of OpenAI, Anthropic or Google AI has a key. See [Default model](canvas.md#default-model).

### Keys, other machines and removal

An endpoint's saved key is only used with the server it was saved for. If you change the base URL to another host or port, or between `http` and `https`, the key field empties and says why. Enter the key for the new server. Saving with the field empty removes the old key.

Endpoints are kept in this browser only. They are not part of an exported workflow, so on another machine or browser, add an endpoint with the same name.

**Remove** and then **Save** deletes an endpoint and its key. Models that name it then show ``No provider called `name`. Add it as an endpoint in Settings.``
