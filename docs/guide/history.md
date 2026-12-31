# Run history and stats

> **On the demo site:** runs are not saved and there is no History page. The Stats panel still works. See [the demo site](canvas.md#the-demo-site).

After a run, **Stats** in the toolbar opens a panel with latency, token counts and cost per node.

![The Run stats panel with total latency, tokens and cost, and the time each node took](images/stats.png)

Runs are saved automatically. A [batch run](batch-runs.md) is one entry that opens to its rows, and a [compare run](#compare-runs) is one entry that opens to its lanes. The **History** page shows:

- Totals: number of runs, success rate, total cost, average duration
- Charts of cost over time, status breakdown and most-used models
- [Wins per model](#wins-per-model), once two different models have been compared
- A table of runs with search by name and a status filter. A batch run has a `batch` badge next to its name and a compare run a `compare` badge. The **Score** column shows what the run's [Score nodes](nodes.md#score) gave

![The History page with totals, three charts, the wins per model chart and table, and the table of runs, where the Score column reads 3 of 4 passed, 4 / 5 and Fail, and a compare run has a compare badge](images/history.png)

A run is `completed`, `error` (a node failed, even if it was skipped) or `cancelled`. A compare run is `error` if any of its lanes is, and a cancelled one is not saved.

**View** opens a run's details: its node outputs, the workflow JSON, a rating bar (thumbs, 1–5 stars, a note, CSV download), **Export JSON**, and **Restore Workflow**, which puts the run's workflow back on the canvas. **Import Run** loads a run exported from another machine. A compare run's details are [laid out by lane](#compare-runs).

![The details of one run: summary, rating bar, Export JSON, Restore Workflow, four scores with their reasons, and node outputs](images/history-detail.png)

## Scores

A run with [Score nodes](nodes.md#score) is saved with their scores.

In the table, the **Score** column shows `Pass`, `Fail` or a number such as `4 / 5` when the run has one score, and a count such as `3 of 4 passed` when it has several. A batch is counted over all its rows and a compare run over all its lanes. `mock` after it means a mock judge gave at least one of them, so no model graded that text. The column is empty for a run with no Score node, and a node that was [not scored](nodes.md#score) is not counted.

The details of a single run list each score under **Scores**, with pass or fail, the reason, and the judge's model (or `rules`). A [batch](batch-runs.md#scores) has a column for each Score node in its table of rows, and the reason is in the row's details. A compare run lists each lane's scores in that lane, above its output.

Scores are part of **Export JSON** and come back with **Import Run**.

## Prompt versions

The details of a single run or a batch list, under **Prompt versions**, the [version](nodes.md#prompt-versions) each agent's prompt was at: `Summarizer · v3`. `v3, edited` means the run used changes to version 3 that were not saved as a version; the exact text is in the run's workflow JSON. An agent is not listed when it has no saved versions or when its prompt was not based on one, and a run from before versions existed lists none. A compare run does not have this list; a [compare of two prompt versions](#a-compare-of-two-prompt-versions) names its versions on its lanes. A prompt changed while a run is going does not change what the run records, unless an agent failed and was retried with the new text.

**Restore Workflow** brings the agents back with all their versions.

## Compare runs

A finished [Compare Mode](compare.md) run is saved as one entry with a `compare` badge in the table. **View** shows one column for each lane, in the order of the model pills when the run started:

- The model's name and ID, and a [badge](#mock-part-mock-and-live-lanes) if any of the run's model calls were mock
- Status, cost and duration, and the error message if the lane failed
- The output of the Result node. If more than one Result node ran, pick which to show above the columns. If none ran, for example because the workflow has none, every column shows the same other node: the last one with an output in the first lane that has any, in the order the nodes were added to the workflow
- **Other outputs**, closed until you open it, with what the other nodes put out
- The lane's rating bar and its **Preferred** button

![A saved compare run with two mock lanes side by side, one rated four stars with a note and marked Preferred](images/history-compare.png)

Marking a lane **Preferred** gives its model the win for that run, which [Wins per model](#wins-per-model) adds up. Press the button again to take the mark off.

The summary above the lanes is for the run as a whole: its cost is the lanes' costs added up, its duration is that of the slowest lane, and its status is `error` if any lane failed. **Restore Workflow** puts back the workflow as it was when the run started, with the models its agents had on the canvas and not the lanes' models.

### A compare of two prompt versions

A run that [compared two versions of a prompt](compare.md#comparing-two-versions-of-a-prompt) has the same `compare` badge and one column for each of its two lanes, with these differences:

- Above the lanes, **Versions of** names the agent, and **Prompt diff** shows the two prompts (and system prompts, when either has one) with the words that differ marked. This is the text each lane ran, also when one side was unsaved.
- Each lane is headed by its version, `v2`, `v2, edited` or `Unsaved`, with the agent's model under it.
- Ratings, **Preferred** and scores work as for any lane. Both lanes ran the same models, so the run gives nobody a [win](#wins-per-model).
- **Top models used** counts the models of the workflow's own agents, once for each lane.

**Restore Workflow** puts back the workflow as it was on the canvas when the run started, with the agent's versions; it does not put either lane's prompt into the fields.

### Mock, part mock and live lanes

The badge next to a lane's model says what the run's agents and LLM judges were set to. It is the same for every lane of a run, and it tells you how far the lanes can differ.

| Badge | The run's agents and LLM judges | What to expect |
|---|---|---|
| `mock` | All mock | No model was called. Every lane has the same scripted output and costs nothing |
| `part mock` | Some live, some mock | The lanes differ, but part of each output is scripted. A lane can have a cost |
| none | All live | Every model call was real |

In the run below the Researcher agent was mock and the Writer agent live, so each lane has a cost and its own text, written from the same scripted notes.

![A part mock compare run: both lanes have a part mock badge, a cost and a different output, and the second is marked Preferred](images/history-compare-part-mock.png)

An LLM judge on a Router or Loop node counts as a model call, although it keeps its own model in every lane. Mock agents with a live judge therefore make a `part mock` run.

### Comparing two lanes

**Word diff** and **Sentence diff** put the output shown for two lanes next to each other and highlight what only one of them has. Above the two texts are the difference in length and how far they diverge. With three or four lanes, two lists appear next to the diff buttons: pick the base lane in the first and the lane to compare it with in the second. With more than one Result node, the diff is of the one picked above the columns.

![Word diff of two lanes: the words only one lane has are highlighted, with the length difference and divergence above and the rating bars below](images/history-compare-diff.png)

The columns stay below the diff without their output, so you can rate while you read it. **Diff off** brings the outputs back.

### Rating lanes

Each lane has its own rating bar, and the run as a whole has none. **Preferred** marks the lane you would pick. Only one lane can be marked, and clicking it again clears the mark. How ratings are saved, downloaded and exported is under [Ratings](#ratings).


## Wins per model

**Wins per model** on the History page adds up which model you preferred across your compare runs. A win is the **Preferred** lane of a compare run. The section appears once a compare run has set two different models against each other.

![Wins per model: a line per model of its wins so far by day, next to a table of wins, runs entered and win rate, with Claude Haiku ahead on four wins from six runs](images/history-wins.png)

- The chart shows each model's wins so far, with a point for every day that has a counted run. A day is dated by when the run started, not by when you marked the lane. Hover over a day for the totals. The first six models to win get a line; the table lists every model.
- **Wins** is the number of runs where the model's lane was preferred.
- **Runs entered** is the number of counted runs the model was in.
- **Win rate** is wins as a share of runs entered.

Three kinds of compare run count for no model, and the line above the chart says how many there are of the first two:

- A run with no Preferred lane. Mark one to have it counted.
- An all-mock run. Every lane has the same scripted output, so preferring one says nothing about the model. A [part mock](#mock-part-mock-and-live-lanes) run does count, because its lanes called their models.
- A run whose lanes all use the same model.

A model in two lanes of a run entered it once, and a win for either lane is one win. Changing or removing a Preferred mark, or deleting a run, updates the numbers.

## Ratings

Thumbs and stars are saved as you click, and a note shortly after you stop typing. `Not saved` appears by the rating if that fails. The download button saves every rating of every run as one CSV file, with the lane and model for compare lanes. It is in the rating bar, or next to the **Lanes** heading for a compare run. Deleting a run deletes its ratings.

Ratings are saved with the run, so **Export JSON** includes them, along with a compare run's lanes and its **Preferred** mark, and **Import Run** brings them back.

Earlier versions kept ratings in the browser's `localStorage`. The first time you open History in that browser, the whole-run ratings of runs that are in History are copied to the database. The browser's copy is left where it is.

Runs, ratings and templates live in `data/runs.db` on the machine running the app.
