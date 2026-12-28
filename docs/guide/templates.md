# Workflow templates

> **On the demo site:** the built-in templates load and run in mock mode only, Save as Template is not available, and the web search templates use sample results. See [the demo site](canvas.md#the-demo-site).

Visit the **Templates** page to load any of the pre-built workflows below. Each one loads into the canvas as a new workflow you can modify. The workflow you had open is not lost: it stays in the list of [saved workflows](canvas.md#saved-workflows).

![The Templates page, with a card and a Load button for each built-in template](images/templates.png)

**Save as Template** in the toolbar stores the current workflow, with a name and description, under your own templates on the same page.

The built-in agents start in mock mode, on the [default model](canvas.md#default-model) for the API keys and endpoints you have: with only an Anthropic key, for example, they load with Claude Haiku 5.5. To run a template for real, switch **Mock / Live** next to the Run button to **Live**; it sets every agent in the workflow at once.

| Template | Nodes | Demonstrates |
|---|---|---|
| Document Summarizer | Document → Agent → Result | PDF upload, text extraction, agent summarization |
| RAG Pipeline | Document → Chunker → Agent → Result | Semantic chunking, context-aware analysis |
| Multi-Agent Analysis | Document → 2 Agents → Synthesizer → Result | Parallel agents feeding one synthesizer |
| Keyword Router | Prompt → Router → 2 Agents → 2 Results | Keyword-based conditional routing |
| LLM Judge Router | Prompt → Router → 2 Agents → 2 Results | AI-evaluated routing conditions |
| Refine Loop | Prompt → Loop → Agent → Result | Iterative refinement with keyword break condition |
| Web Search Pipeline | Prompt → Web Search → Agent → Result | Live web search feeding an agent |
| Code Gen + Execute | Prompt → Agent → Code Exec → Result | Generate JavaScript and run it in the browser |
| API Fetch + Analyze | Prompt + HTTP → Agent → Result | Fetch real API data, analyze with LLM |
| DB Query + Report | Database → Agent → Result | Query mock database, generate report |
| Research & Code Pipeline | Prompt → Web Search → Agent → Code Exec → Result | Full search-to-code pipeline |

## Document Summarizer

Drop in a PDF or text file and get a structured bullet-point summary. This is a good first workflow to run after setting up your API keys. It exercises file upload, PDF extraction, and a live agent call in one short chain.

## RAG Pipeline

Demonstrates the Chunker node splitting a long document into 500-character semantic chunks before passing them to an agent. This is the pattern to use whenever a document might exceed a model's context window, or when you want the agent to reason about the document in segments.

## Multi-Agent Analysis

Two agents process the same source document in parallel with different instructions, one extracts facts and the other provides historical context. A third synthesizer agent receives both outputs and produces a final integrated report. A good demonstration of how a single node's output can fan out to multiple downstream agents.

## Keyword Router

A prompt routes to one of two agents based on whether keywords like "weather" or "travel" appear in the input. Edit the Prompt node's text to trigger different branches. This is the simplest and cheapest form of conditional routing.

## LLM Judge Router

Instead of keywords, an LLM judge evaluates whether the input describes an urgent issue or a standard request, then routes accordingly. Like the agents, the judge loads in mock mode, where it takes the first route without calling a model; switch to Live to see it decide. This pattern handles inputs that keyword matching can not, nuanced language and paraphrasing.

## Refine Loop

An agent iteratively improves a product description up to 3 times. The loop exits early if the agent ends its reply with the word "APPROVED" on a line of its own, demonstrating a keyword break condition; the loop removes that line before passing the text on. In mock mode the agent has two scripted replies, so the loop runs two passes and exits on the second. Useful for understanding iterative self-critique patterns before building more complex refinement workflows.

## Web Search Pipeline

Enter a research topic and the workflow searches the web using Brave Search, then an agent synthesizes the results into a summary. Requires a `BRAVE_API_KEY` in your environment (see [API keys](api-keys.md)). A good test of the Tool node in a real multi-step pipeline.

## Code Gen + Execute

An agent generates JavaScript code based on your prompt, and that code is immediately executed in a browser-side Node.js sandbox. The Result node shows the program's actual stdout output rather than just the generated source. Demonstrates the code execution Tool node and a simple two-step generation → execution pattern.

## API Fetch + Analyze

Uses the HTTP tool to fetch user data from a public API endpoint, then a data-analyst agent receives both your instructions (from a Prompt node) and the API response as combined context. A good template for any workflow that needs to pull in live external data before reasoning about it.

## DB Query + Report

Runs a SQL query against a mock database dataset and passes the results to an agent that formats a readable summary report. A useful starting point for workflows that will eventually connect to a real database.

## Research & Code Pipeline

A full multi-tool chain: web search for a topic, pass results to an agent that generates JavaScript, run the code in the browser sandbox, and display the output. The longest template in terms of node count, useful for seeing how multiple Tool nodes compose in sequence.
