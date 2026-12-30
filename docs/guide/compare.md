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

## Saved compare runs

A finished compare run is saved to History as one run with a lane for each model. A run you cancel is not saved, and neither is one that stops because you cleared the canvas or opened another workflow while it ran.

Open it there to read the lanes side by side, rate each one and mark the one you prefer. See [compare runs in History](history.md#compare-runs).

A workflow with [Score nodes](nodes.md#score) is scored once in each lane. While the run is going, the score is a line in that lane's column. In History each lane lists its own scores. The judge of a Score node keeps its own model in every lane, so every lane is graded by the same judge. A score does not pick the preferred lane or count as a win: that stays your call.

A run is saved in mock mode too. Each lane then has a `mock` badge, or `part mock` if only some of the workflow's agents and LLM judges were live. See [mock, part mock and live lanes](history.md#mock-part-mock-and-live-lanes).
