# Node types

## Prompt

The Prompt node is an input node. It provides a block of text, a user query, a set of instructions, or any starting content, to whatever nodes are connected downstream. Every workflow that does not start with a Document upload typically starts with a Prompt.

**Properties:**

| Property | Description |
|---|---|
| Name | Optional label shown on the canvas |
| Text | The prompt text (freeform, any length) |

## Agent

The Agent node runs an LLM call. It receives text from all connected upstream nodes, combines that context with its own prompt, and sends the result to the configured model. The response is passed to any downstream nodes.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| Model | Provider and model, e.g. `openai/gpt-6-luna`. Pick a suggestion or type any model ID: see [Choosing a model](#choosing-a-model). A new agent starts with the default model: see [Default model](canvas.md#default-model). |
| Mode | **Mock** (free, no API key needed, returns a scripted or stock reply) or **Live** (calls real API). Mock only on [the demo site](canvas.md#the-demo-site) |
| Mock responses | Mock mode only, optional. What the agent replies instead of the stock reply (which only says that no model was called). The built-in templates come with replies for every agent. Put a line with only `---` between replies to give a different one on each call in a run (each pass of a loop); the last one repeats. |
| Streaming | When enabled, tokens appear in the console one by one as they arrive |
| System prompt | Optional. The agent's role and standing instructions, sent as the system message. Leave empty to send none. |
| Prompt | Instructions for the model. Combined with any upstream context. The line under the field saves the wording as a version: see [Prompt versions](#prompt-versions). |
| Temperature | 0–2. 0 = deterministic, 2 = highly creative. Default: 0.7 |
| Max Tokens | Maximum response length, under **Advanced Settings**. Range 1–100,000. Empty by default, which sends no limit: Anthropic models then stop at 4096 tokens, and other providers use their own limit. |
| Read Keys | Comma-separated memory keys to read before execution (see [Memory](#memory)) |
| Write Key | Memory key to write the agent's output to after execution |

**Model input.** After a run, select an agent to see a **Model input** section at the bottom of its properties: the exact messages the model was given (system prompt, memory, context and prompt, in the order sent) with the model, temperature and max tokens. There is one entry per call, so an agent in a loop has one per pass. It works in mock mode too, where it shows what would have been sent. A router or loop with a live LLM judge shows its judge calls the same way. The section covers the latest run on the canvas and is not saved.

![Agent properties after a run, showing Read Keys, Write Key and the Model input section with the message that would be sent](images/agent-properties.png)

### Prompt versions

Editing a prompt overwrites it. To keep a wording, press **Save version** under the Prompt field, type a note if you want one, and press Enter. The versions are numbered v1, v2, v3 and each holds the prompt and the system prompt together.

The line under the field says which version the fields hold:

| Label | Meaning |
|---|---|
| No saved versions | Nothing has been saved for this agent yet |
| `v3` | The prompt and system prompt are exactly version 3 |
| `v3, edited` | They started as version 3 and have been changed since. Typing the text back makes it `v3` again |
| Not saved as a version | The agent has versions, but the fields are not based on one (a workflow file edited by hand, for example) |

**History** opens the list of versions, newest first, with the time and note of each. Select one to read it. **Compare with** sets it against any other version, or against the unsaved text in the fields, and marks the words that differ; it starts on the version before the one selected, and for unsaved text on the version it was edited from. **Restore** puts the selected version back into the fields. Nothing is lost by restoring: Undo brings back what was there. **Run side by side** runs the workflow once with the selected entry and once with the one under **Compare with**, on the Compare screen: see [comparing two versions of a prompt](compare.md#comparing-two-versions-of-a-prompt).

![The prompt version dialog with three versions, a note on two of them, and the words that changed between v2 and v3 marked](images/prompt-versions.png)

Good to know:

- A saved version cannot be changed or deleted. Undo right after saving removes it.
- Versions belong to the agent and travel with the workflow: they are kept when the page is reloaded and in exported files, templates and workflows restored from History.
- A single run or a batch in [History](history.md#prompt-versions) lists the version each agent used.
- A version cannot be restored, and two cannot be run side by side, while a run is going: a single run, a compare run or a batch.

### Choosing a model

Every model field is a text field with suggestions: agents, the LLM judge of a router, loop or Score node, and the pills in [Compare Mode](compare.md). A model is written as `provider/model-id`. The provider is `openai`, `anthropic`, `google`, `ollama` or the name of an [endpoint you added](api-keys.md#openai-compatible-endpoints). You can type any model ID, listed or not. The ID may contain slashes, as in `openrouter/meta-llama/llama-3.1-70b`.

A note under the field may say one of these:

| Note | Meaning |
|---|---|
| Write the model as provider/model-id. | The provider or the model ID is missing |
| No provider called `x`. Add it as an endpoint in Settings. | `x` is not a built-in provider or an endpoint in this browser |
| No price is known for this model, so its cost shows as $0. | Not a problem: the model runs. This covers an OpenAI, Anthropic or Google AI model that is not in the built-in list, and every model on an endpoint |

A provider that needs a key and has none gets a note about that instead of the price note.

**Suggested models:**

| Provider | Models |
|---|---|
| OpenAI | gpt-6.3-astra, gpt-6.2-sol, gpt-6.1-terra, gpt-6-luna |
| Anthropic | claude-fable-5-2, claude-opus-5-6, claude-sonnet-5-6, claude-haiku-5-5, claude-opus-4-6, claude-sonnet-4-6, claude-haiku-4-5-20251001 |
| Google AI | gemini-4-carbon, gemini-4-neon, gemini-helium, gemini-3.5-flash-lite |
| Ollama | Discovered from your local Ollama installation |
| Endpoints | The server's own list, when it has one |

The built-in list and its prices live in `lib/providers/pricing.ts`.

Write `{{input}}` in a prompt to place the upstream output at that spot. A prompt without the placeholder receives the upstream output as a separate context message before it.

## Document

The Document node uploads a file and extracts its text content, passing it to downstream nodes. It supports PDFs (including multi-page documents), plain text, Markdown, and common code file types. A Document node with no file, or with a file that has no text in it, fails with an error, so nothing downstream runs on an empty document.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| File | Upload button, accepts .pdf, .txt, .md, .js, .ts, .py, .jsx, .tsx, .json, .csv |
| Preview | First 1,000 characters of extracted content (read-only) |
| File info | Shows filename, type, size, and character count (populated after upload) |

File size limit is 10MB. PDF text extraction uses `pdfjs-dist` and works on most text-based PDFs. Image-only (scanned) PDFs are not supported.

## Chunker

The Chunker node splits large text into smaller, overlapping chunks. This is useful when document content exceeds a model's context window, or when you want to process segments of a document independently before aggregating results.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| Strategy | **Fixed**: splits at exact character count. **Semantic**: splits at sentence boundaries. |
| Chunk Size | Target size in characters. Range 10–10,000. Default: 500 |
| Overlap | Characters shared between adjacent chunks (provides continuity). Range 0–Chunk Size. Default: 50 |

Output chunks are joined with a `---CHUNK---` delimiter. The canvas node badge shows the number of chunks produced after execution.

![Chunker properties: Semantic strategy, chunk size 500, overlap 50, and a result of 3 chunks](images/chunker.png)

## Score

The Score node grades the text that reaches it and records a score with a reason. It is a measurement: the text is passed on unchanged, and a fail does not stop the run or mark it as an error. Put it between the node you want to grade and the Result.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas, and the name the score is saved under |
| Score by | **Rules**: checks that need no model. **LLM judge**: a model grades the text against a rubric. |

Both sets of settings are kept when you switch between the two.

**Rules**

Add one or more rules. The text passes when every rule passes, and the reason names each rule it failed.

| Rule | Passes when |
|---|---|
| Contains | The text contains the given text. Ignores case unless **Match case** is ticked |
| Matches regex | The pattern matches somewhere in the text. Flags such as `i` go in the second field |
| Is valid JSON | The whole text parses as JSON. Text around the JSON, or a code fence, fails it |
| Length | The text has at least the minimum and at most the maximum number of characters. Either can be left empty |

A rule that is not filled in, or a pattern that is not a valid regex, is flagged in the panel and fails the node when the workflow runs. So does a Score node with no rules.

**LLM judge**

| Property | Description |
|---|---|
| Judge mode | **Mock** makes no model call and gives the score set under **Score in mock runs**. **Live** calls the judge model. A new Score node starts in mock |
| Judge model | Written as `provider/model-id`; any model ID can be typed (see [Choosing a model](#choosing-a-model)) |
| Rubric | What a good answer looks like. The judge is given this and the text, and nothing else |
| Scale | **Pass / fail**, or **1 to 5** |
| Passes at | For 1 to 5: the lowest score that counts as a pass. Default: 3 |

The judge replies with a score and a reason of a sentence or two. The call is listed under **Model input** in the properties panel, and its tokens and cost are counted in the run. The Mock / Live switch next to Run sets the judge along with the agents.

![A Score node between an agent and a Result after a mock run, showing 3 / 5 and mock under the node, with the judge settings in the properties panel](images/score-node.png)

**When the judge gives no score**

If the call to a live judge fails (a rate limit, a network error), or its reply has no score that can be read, the node shows **Not scored**. The text is still passed on, the run carries on, and nothing is recorded as a pass or a fail. The console has the judge's error.

The node fails, like any other, when the judge cannot be called at all: the model's provider does not exist, or it needs an API key and has none.

**Where the score shows up**

- Under the node on the canvas: `Pass`, `Fail` or `4 / 5`, with `mock` when a mock judge gave it
- In the console, with the reason
- Under **Last score** in the properties panel
- In [History](history.md#scores): for a single run, for each row of a [batch](batch-runs.md#scores) and for each lane of a [compare run](compare.md#saved-compare-runs)
- In the Batch tab, as a column for each Score node

A Score node in a loop is scored on every pass, and the last pass is the one saved.

## Router

The Router node evaluates incoming text against configurable conditions and routes execution to exactly one downstream path. Connect each route's output handle to a different branch of your workflow.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| Strategy | How routes are evaluated (see below) |
| Routes | List of named routes, each with a condition |
| Default Route | Optional fallback if no condition matches |

**Strategy: Keyword**

Each route defines a list of keywords, a match mode (Any = any one keyword matches, All = all must match), and optional case sensitivity. Fast and free, no API call required.

![A keyword router after a run, with the taken route highlighted and the routes listed in the properties panel](images/router-keyword.png)

**Strategy: Sentiment**

Each route defines a target sentiment (positive, negative, or neutral) and a confidence threshold between 0 and 1. Routes to the path whose sentiment most closely matches at or above the threshold.

**Strategy: LLM Judge**

Each route provides a custom prompt that asks an LLM whether the input matches the route's intent. Set a judge model on the router, written as `provider/model-id`; any model ID can be typed (see [Choosing a model](#choosing-a-model)). More flexible than keywords but costs tokens on every evaluation.

The judge has its own **Judge mode**. In **Mock** it makes no model call and takes the route set under **Route taken in mock mode**; in **Live** it calls the judge model. A new LLM Judge router starts in mock. If a live judge returns no text, the node fails with `The judge model returned no text.`

**Strategy: JSON Field**

Each route extracts a specific field from a JSON input using dot-notation (e.g. `user.role`) and compares it to a target value using an operator: equals, contains, gt (greater than), or lt (less than).

## Loop

The Loop node repeats a section of the workflow up to a maximum number of iterations. It has two output handles: **continue** on the right (feeds the loop body on each iteration; connect the end of the body back to the loop's input) and **exit** at the bottom (routes to downstream nodes when the loop finishes or a break condition is met).

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| Max Iterations | Maximum loop count. Range 1–100. Default: 10 |
| Break Condition | When to exit early (see below) |

**Break conditions:**

| Condition | Behavior |
|---|---|
| Always | Loop runs exactly Max Iterations times with no early exit |
| Keyword | Exits early if the loop body's output contains any of the specified keywords. A keyword on a line of its own at the end of the output is removed from what the loop passes on |
| LLM Judge | Exits early if an LLM evaluates a custom prompt as true. Needs a judge model, written as `provider/model-id` ([any model ID](#choosing-a-model)). In mock **Judge mode** it makes no model call and never breaks. A live judge that returns no text fails the node with `The judge model returned no text.`, and one whose provider needs a key and has none fails it too |

![A loop that exited on its second pass, with its break condition and status in the properties panel](images/loop.png)

## Memory

The Memory node provides a named key-value store for passing data between nodes that are not directly connected, or for persisting values across loop iterations. Agents read from and write to memory using the **Read Keys** and **Write Key** properties on their properties panel.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| Scope | **Workflow**: resets at the start of each run. **Global**: persists across runs within the same browser session. |
| Mode | **Write**: stores the incoming text under the node's name (a JSON object is stored one key per field). **Read**: outputs stored values to the next node. |
| Keys | In read mode, the keys to output (empty reads everything). In write mode, filled in with the keys stored on the last run. |

Agents use memory directly: **Read Keys** are looked up before the model is called and passed to it as a `Memory:` message, and the agent's output is stored under its **Write Key**. Agent keys live in workflow memory, with global memory as a fallback when reading.

**Show Memory** on the canvas draws which nodes read and write the same keys. Stored values are listed in the **Memory** tab next to the console.

![The Memory tab listing the key an agent wrote, with its type and value](images/memory-tab.png)

## Human Review

The Human Review node pauses workflow execution and presents the incoming content to a human reviewer. Execution does not continue until the reviewer takes action. Use this for quality gates, safety reviews, or any step that requires human judgment before proceeding.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| Instructions | Optional guidance shown to the reviewer explaining what to look for |
| Review Mode | **Approve/Reject**: reviewer approves or rejects the content as-is. **Edit & Approve**: reviewer can modify the content before approving. |
| Multi-Reviewer | Enable to require sign-off from multiple reviewers (2–10 reviewers) |

When Multi-Reviewer is enabled, you also configure the approval rule:

| Rule | Meaning |
|---|---|
| any (1-of-n) | Any single reviewer's approval is sufficient |
| all-required | Every reviewer must approve |
| m-of-n | At least M out of N reviewers must approve |

![The review dialog, with the instructions, the content to review and the Reject and Approve buttons](images/human-review.png)

## Tool

The Tool node performs external actions, web searches, HTTP requests, JavaScript execution, or database queries. It receives upstream text as context and passes its output downstream.

**Properties:**

| Property | Description |
|---|---|
| Name | Label shown on canvas |
| Tool Type | The type of tool action (see below) |

**Tool Type: Web Search**

Searches the web using Brave Search.

| Option | Description |
|---|---|
| Max Results | Number of results to return. Range 1–10. Default: 5 |
| Include Domains | Optional comma-separated list of domains to restrict results to |
| Exclude Domains | Optional comma-separated list of domains to omit from results |

Requires a `BRAVE_API_KEY` environment variable set in your `.env.local` file (see [API keys](api-keys.md)). On [the demo site](canvas.md#the-demo-site) it returns sample results.

**Tool Type: HTTP Request**

Makes an HTTP request to any URL and returns the response body.

| Option | Description |
|---|---|
| Method | GET, POST, PUT, or DELETE |
| URL | The endpoint to call |
| Headers | Key/value pairs (add or remove as needed) |
| Body | Optional request body (for POST/PUT) |
| Auth | Optional Bearer token or API key header |

![HTTP tool properties: method, URL, headers, auth and body](images/tool-http.png)

**Tool Type: Code Execution**

Runs JavaScript in a browser-side Node.js environment powered by WebContainers. The sandbox boots on first use, which can take a few seconds.

| Option | Description |
|---|---|
| Code | The JavaScript to execute (textarea) |
| Timeout | Maximum execution time in seconds. Range 1–60. Default: 10 |

**Tool Type: Database** *(mock only)*

Accepts a SQL query and returns simulated data. No real database connection is made.

| Option | Description |
|---|---|
| Connection String | Display only (no connection is established) |
| Query | SQL query to run against the mock dataset |

## Result

The Result node is a terminal node that displays the final output of the workflow. Every workflow should end with at least one Result node.

**Properties:**

| Property | Description |
|---|---|
| Name | Optional label shown on canvas |
| Output | Read-only display of execution output (populated after the workflow runs) |
