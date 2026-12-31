# Using the canvas

## Building a workflow

The **palette** on the left lists all available node types. Drag any node type onto the canvas to create an instance; it lands where you drop it. Nodes can be repositioned by dragging them. **Clear** in the toolbar empties the canvas, and [can be undone](canvas.md#undo-and-redo).

To connect two nodes, drag from the **output handle on a node's right edge** to the **input handle on another node's left edge**. A visible arrow confirms the connection. Data flows in the direction of the arrow. Prompt and Document nodes start a flow, so they have an output handle only, on the point of their shape. Router nodes have one output per route down their right edge (plus a default route at the bottom); Loop nodes have **continue** on the right and **exit** at the bottom.

To delete a connection, click on the edge arrow and press Backspace or Delete.

![The editor: node palette on the left, canvas in the middle, properties of the selected agent on the right, console along the bottom](images/editor-overview.png)

## Editing node properties

Click any node to open its **properties panel** on the right sidebar. Changes take effect immediately, there is no save button.

## Undo and redo

**Cmd+Z** (Ctrl+Z on Windows and Linux) undoes the last edit, and **Shift+Cmd+Z** (Shift+Ctrl+Z, or Ctrl+Y) redoes it. The two arrow buttons at the start of the toolbar do the same.

- What can be undone: adding, deleting, moving and connecting nodes, edits in the properties panel, the Mock / Live switch, and **Clear**.
- A drag is one step, and so is a burst of typing in one field or a held arrow key. Deleting a node and its connections is one step.
- While the cursor is in a text field, the shortcut undoes typing in that field, as it does anywhere in the browser. Click the canvas first to undo the edit as a whole. After a dropdown or a checkbox the shortcut works straight away.
- While a dialog such as Settings is open, the shortcut leaves the workflow alone.
- Undo is not available while a workflow is running. It does not touch the results of the last run: nodes that are still on the canvas keep their state and output.
- The history holds up to 100 steps. It is kept until you reload the page or open another workflow, and it does not cover renaming a workflow.

## Running a workflow

Click **Run** in the toolbar. The executor sorts the graph, then runs nodes in dependency order. Nodes that do not depend on each other run at the same time:

1. A node's outline turns into dashes that travel around it while it executes: **purple** for an agent, **yellow** for any other node. The edges feeding it march in the same colour.
2. Nodes turn **green** when complete.
3. Nodes turn **red** if an error occurs, and show the error message on the card.

![A run in progress: two agents with purple dashed outlines, their incoming edges marching, and the Cancel and Pause buttons in the toolbar](images/run-in-progress.png)

## Execution controls

| Button | Behavior |
|---|---|
| Run | Start or restart workflow execution |
| Pause | Finish the nodes that are running, then hold |
| Resume | Continue from where execution paused |
| Cancel | Stop immediately, abort LLM requests in flight, and reset all nodes to idle |

## The console

The panel at the bottom has three tabs: **Console**, **Memory** and **Audit trail**. The console displays real-time output from every node. During streaming, tokens appear one by one as they arrive from the API.

The console auto-scrolls to follow new output. If you manually scroll up while a workflow is running, auto-scroll pauses. Scroll back to the bottom to re-enable it.

Model output that is written in markdown (headings, bold text, tables, fenced code) is rendered in the console. Click **Markdown: on** in the console's header to see the exact text instead. Output without that kind of markup, such as code an agent wrote for a tool to run, is always shown as it is. The final output appears in the console as a short preview; the full text is in the Result node.

The **Memory** tab shows the values a run stored and how they changed. The **Audit trail** tab lists router decisions, human reviews and memory writes, and can export them as JSON. Both cover the current page session only.

## Mock and live

Every agent runs in mock mode (a canned reply, no API call) or live mode (a real call that costs money). A mock reply takes a second or two to arrive and types out in the console when the agent has Streaming on, so a mock run looks like a live one; the line is marked `[MOCK]`. So does an LLM judge on a router or a loop: in mock mode a router's judge takes the route you pick for mock runs (the first route unless you change it), and a loop's judge never breaks, so the loop runs to its iteration limit. Set the mode per node in the properties panel, or use the **Mock / Live** switch next to the Run button to set every agent and judge in the workflow at once. The switch shows neither option selected when they differ.

A workflow saved before judges had a mode keeps its judges live, as they always were; the switch shows that, and setting it to Mock stops the calls.

Switching to live, with the toolbar switch or on one agent or judge, first shows what that will cost: the models the agents and LLM judges will call with their prices (`price not known` where the app has none), and a warning if a provider has no API key or does not exist. Tick **Don't show this again** to skip it in future; **Show the cost warning before switching agents to live** in Settings turns it back on.

![The dialog shown before switching to live, listing the model, its price, the agents that will call it and a missing API key warning](images/go-live.png)

## The demo site

The public demo is the same editor with everything that needs a server or an API key switched off, so some of what this guide describes is not there:

- There is no live mode. Every agent and LLM judge runs in mock, and the **Mock / Live** switch and the per-node mode controls are not shown. A workflow you import is set to mock when it opens.
- **Settings**, **Compare** and **Save as Template** are not in the toolbar, and there is no **History** page. Runs are not saved; **Stats** still works for the run on the canvas.
- A Web Search tool returns sample results that say they are made up.

Everything else works: the built-in templates, editing, undo, import and export, and your workflows are saved in your browser. To use real models, run the app on your own machine as the README describes.

## Default model

Built-in templates and new agents start with a default model: the inexpensive model of the first of these you have a key for (OpenAI: GPT-6 Luna, Anthropic: Claude Haiku 5.5, Google: Gemini 3.5 Flash-Lite, tried in that order). With none of those keys, it is the default model of the first [endpoint](api-keys.md#openai-compatible-endpoints) that has one. To prefer one provider or endpoint, choose it under **Default model** in Settings. A chosen endpoint that has since been removed is passed over. So is a chosen provider without a key, unless nothing else on this list can be used: its model is then the default, and works in mock mode. Workflows you saved or imported keep the models they were saved with, and so do agents already on the canvas: after changing the default, load the template again or change each agent's model.

An agent whose provider has no key says so under its model. With a key, an OpenAI, Anthropic or Google AI model that is not in the built-in list, such as one a provider has retired, gets a note that no price is known. An Ollama model gets no note, listed or not, because local models are free. If the provider no longer serves a model, the run fails with the provider's error. See [Choosing a model](nodes.md#choosing-a-model).

## Error recovery

When a node fails, the run waits and an **error panel** appears in the corner of the canvas with three options. The canvas and the properties panel stay usable while it is open, so you can fix the failed node first. If the panel covers something, drag it by its header.

- **Retry**: re-execute the failed node as it is now (after fixing a prompt, choosing another model or uploading a file)
- **Skip**: leave the node in an error state and continue with downstream nodes. A node left with no input at all is not run (the console says so), so a live agent is not paid to read nothing; a node that has another input still runs
- **Abort**: cancel the entire run and reset all nodes to idle

![The error panel over the canvas, with Retry, Skip and Abort, next to a Document node that has no file](images/error-panel.png)

A run in which a node failed and was skipped is recorded in History as `error`, not `completed`, and its console ends with "Done with 1 skipped error" in place of "Done". A Result node that the skip left with nothing to show says "No input received" and does not turn green. Time spent waiting at the error panel, or paused, is not counted in the run's duration in History.

A workflow whose connections form a cycle (other than through a Loop node) does not run: the nodes in the cycle are marked with an error that says so.

## Importing and exporting

Use **Export JSON** in the toolbar to download the current workflow as a JSON file named after the workflow. Use **Import JSON** to load a previously saved workflow; a file that is not a valid workflow is reported in the console and leaves the canvas unchanged. The file holds the workflow only: results and node states from the last run are left out. The app also keeps your workflows in the browser by itself: see [Saved workflows](#saved-workflows).

## Saved workflows

The workflow on the canvas is saved in this browser as you work, once it has at least one node. Reload the page or come back later and it is there again, with its name and the text of any uploaded documents. Results and node states from a run are not saved.

The button next to the workflow name opens the list of saved workflows, newest first:

- **New workflow** starts an empty canvas. The workflow you were on stays in the list.
- Click a workflow to switch to it.
- The pencil renames a workflow. Editing the name in the header renames the one that is open.
- The bin deletes a workflow, after asking. This cannot be undone.

![The saved workflows menu, with New workflow at the top and three saved workflows below](images/saved-workflows.png)

Loading a template, importing a JSON file and restoring a run from History each open as a new saved workflow, so they never overwrite the one you were working on. An imported file that carries no name is named after the file. **Clear** empties the workflow that is open; it stays in the list with no nodes.

Saved workflows live in this browser only. They are not shared with other browsers or devices, and clearing the site's data removes them. To move a workflow somewhere else or keep a copy, use **Export JSON**. With the same workflow open in two tabs, the tab that changed last is the one that is kept.

A **Not saved** marker next to the name means the browser refused to store the workflow (storage is full, or blocked in a private window). The console says why. The workflow still works; export it if you want to keep it. While it is unsaved, the menu asks before it switches to another workflow, and the app keeps trying: once storage works again the workflow is saved, including one you switched away from in the meantime.

Changes made in the last moment before a tab is closed are kept as well and written the next time the app opens, as long as the workflow is small enough for the browser's quick storage (about 5 MB, so not one with large documents).
