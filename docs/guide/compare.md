# Compare Mode

> **On the demo site:** Compare Mode is not available. See [the demo site](canvas.md#the-demo-site).

Compare Mode runs the same workflow against multiple LLM providers simultaneously and shows their outputs side by side. Use it to evaluate quality differences between models, validate that a cheaper model matches a more expensive one, or stress-test a prompt across providers.

## Activating Compare Mode

Click the **Compare** button in the toolbar. The console at the bottom switches to a multi-column layout, and provider pills appear below the toolbar run controls. In a compare run every agent uses the lane's model, a failing node is skipped rather than opening the error dialog, and the run is not saved to History.

## Configuring providers

Each pill represents one parallel run lane.

| Action | How |
|---|---|
| Add a provider | Click **+ Add** (maximum 4 lanes) |
| Remove a provider | Click × on any pill (minimum 2 lanes) |
| Change model | Use the dropdown on each pill to select any supported model |

By default, two provider lanes are shown when Compare Mode is first activated.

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
