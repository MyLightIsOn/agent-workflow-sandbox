# Compare Mode

> **On the demo site:** Compare Mode is not available. See [the demo site](canvas.md#the-demo-site).

Compare Mode runs the same workflow against multiple models simultaneously and shows their outputs side by side. Use it to evaluate quality differences between models, validate that a cheaper model matches a more expensive one, or stress-test a prompt across providers.

## Activating Compare Mode

Click the **Compare** button in the toolbar. The console at the bottom switches to a multi-column layout, and provider pills appear below the toolbar run controls. In a compare run every agent uses the lane's model, and a failing node is skipped rather than opening the error dialog.

## Configuring providers

Each pill represents one parallel run lane.

| Action | How |
|---|---|
| Add a provider | Click **Add model** (maximum 4 lanes) |
| Remove a provider | Click × on any pill (minimum 2 lanes) |
| Change model | Click the pill's model field, then pick a suggestion or type `provider/model-id` |

By default, two provider lanes are shown when Compare Mode is first activated.

![Compare Mode with two model pills under the toolbar and one console column for each](images/compare.png)

A pill takes [any model ID](nodes.md#choosing-a-model), including one on an [endpoint you added](api-keys.md#openai-compatible-endpoints), so you can put several servers side by side. It shows the model's name if the model is listed and its ID otherwise. Hover over a pill's model to read its note, if it has one:

- `Write the model as provider/model-id.`: the provider or the model ID is missing.
- ``No provider called `x`. Add it as an endpoint in Settings.``: there is no built-in provider or endpoint of that name.
- `No API key for x. This will fail until one is added in Settings.`: the provider needs a key and has none.
- `No price is known for this model, so its cost shows as $0.`: the model runs; only its price is unknown.

## Shadow Test Mode

Click the lock icon on the first pill to engage **Shadow Test Mode**. The locked lane is pinned to your local Ollama model. Use this to compare a local model's output against a frontier model without modifying any Agent nodes in your workflow. The lock icon and "Local" label in the column header distinguish the shadow lane visually.

## Running in Compare Mode

Click **Run** as normal. The workflow executes once per configured lane in parallel. Each lane's output streams into its own column in real time. Execution controls (Pause, Resume, Cancel) apply to all lanes simultaneously.

## Reading the output

Each column shows:

- A header displaying the provider and model name (locked shadow lanes show a lock icon and "Local")
- The full execution log for that lane, with all node outputs in order
- Auto-scroll follows new output during streaming; manually scrolling up pauses auto-scroll until you return to the bottom

## Diff Mode

When exactly 2 provider lanes are configured, diff mode controls appear in the console header. Three options are available:

| Button | Behavior |
|---|---|
| Diff off | Both columns display independently (default) |
| Word diff | Highlights word-level differences between the two outputs |
| Sentence diff | Highlights sentence-level differences between the two outputs |

In diff mode:
- **Purple highlights** indicate content present only in the left (base) output
- **Blue highlights** indicate content present only in the right (compare) output
- The header shows the character count delta between the two outputs and a divergence percentage

Click **Flip** to swap which lane is treated as the baseline for diff calculations.

## Comparing two versions of a prompt

Compare Mode can also set two wordings of one agent's prompt against each other, with everything else the same. Open the agent's [version history](nodes.md#prompt-versions), select one entry, pick the other under **Compare with**, and click **Run side by side**. The dialog closes, the editor switches to Compare Mode and the workflow runs once for each of the two.

![Compare Mode running two versions of one agent's prompt: the line "Comparing v2 and v3 of Copy Refiner" under the toolbar and a console column for each version](images/compare-versions.png)

- The two lanes differ only in that agent's prompt and system prompt. No model is overridden: every agent keeps its own model and its own mock or live mode. As in any compare run, a failing node is skipped.
- Either side can be the unsaved text in the fields (**Current**), so you can try an edit against the saved version before saving it. It is labelled by the version it was edited from, `v3, edited`, or `Unsaved` when it was not based on a version.
- In place of the model pills, the line under the toolbar says what is compared, for example `Comparing v2 and v3, edited of Copy Refiner`. Each column is headed by its version and the agent's name.
- **Run again**, or **Run**, runs the same pair again. With **Current** on one side you can keep editing the prompt and running; each run uses the text as it is when the run starts.
- **Compare models** goes back to the model pills, which are as you left them. Leaving Compare Mode or opening another workflow also ends the version compare. (If you leave Compare Mode during its run, it ends when the run does; come back before then and it is still there.)
- The version compare ends by itself when its pair is gone: the agent was deleted, a version was removed by Undo, or the edit on the **Current** side was saved or typed back. The line under the toolbar then says the versions are no longer there, and the next **Run** runs nothing and says so in the console; press it again to compare the models. (If it was an edit you typed back, type on and the compare is as it was.) A run that is going is not affected: its columns keep their names until it ends.
- Two sides with the same text are not run: **Run side by side** is off for two entries that read the same, and when an edit on the **Current** side comes to match the other side, **Run again** is off and the line under the toolbar says there is nothing to compare.
- When the agent is in mock mode, both lanes get the same canned reply, and the line under the toolbar says so. Switch the agent to live to see the two prompts give different answers.

The run is saved to History like any compare run, with the two versions as its lanes: see [a compare of two prompt versions](history.md#a-compare-of-two-prompt-versions).

## Saved compare runs

A finished compare run is saved to History as one run with a lane for each model. A run you cancel is not saved, and neither is one that stops because you cleared the canvas or opened another workflow while it ran.

Open it there to read the lanes side by side, rate each one and mark the one you prefer. See [compare runs in History](history.md#compare-runs).

A workflow with [Score nodes](nodes.md#score) is scored once in each lane. While the run is going, the score is a line in that lane's column. In History each lane lists its own scores. The judge of a Score node keeps its own model in every lane, so every lane is graded by the same judge. A score does not pick the preferred lane or count as a win: that stays your call.

A run is saved in mock mode too. Each lane then has a `mock` badge, or `part mock` if only some of the workflow's agents and LLM judges were live. See [mock, part mock and live lanes](history.md#mock-part-mock-and-live-lanes).
