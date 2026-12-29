# Run history and stats

> **On the demo site:** runs are not saved and there is no History page. The Stats panel still works. See [the demo site](canvas.md#the-demo-site).

After a run, **Stats** in the toolbar opens a panel with latency, token counts and cost per node.

![The Run stats panel with total latency, tokens and cost, and the time each node took](images/stats.png)

Runs are saved automatically. A [batch run](batch-runs.md) is one entry that opens to its rows, and a [compare run](#compare-runs) is one entry that opens to its lanes. The **History** page shows:

- Totals: number of runs, success rate, total cost, average duration
- Charts of cost over time, status breakdown and most-used models
- A table of runs with search by name and a status filter

![The History page with totals, three charts and the table of runs](images/history.png)

A run is `completed`, `error` (a node failed, even if it was skipped) or `cancelled`. A compare run is `error` if any of its lanes is, and a cancelled one is not saved.

**View** opens a run's details: its node outputs, the workflow JSON, a rating bar (thumbs, 1–5 stars, a note, CSV download), **Export JSON**, and **Restore Workflow**, which puts the run's workflow back on the canvas. **Import Run** loads a run exported from another machine. A compare run's details are [laid out by lane](#compare-runs).

![The details of one run: summary, rating bar, Export JSON, Restore Workflow and node outputs](images/history-detail.png)

## Compare runs

A [Compare Mode](compare.md) run has a `compare` badge in the table. **View** shows one column for each lane:

- The model, and a badge for what the run's agents and LLM judges were set to: `mock` if none was live, `part mock` if some were live and some mock, and no badge if all were live. A `part mock` lane can have a cost, and part of its output is scripted
- Status, cost and duration, and the error message if the lane failed
- The output of the Result node. If more than one Result node ran, pick which to show above the columns. If none ran, for example because the workflow has none, every column shows the same other node: the last one with an output in the first lane that has any, in the order the nodes were added to the workflow
- **Other outputs**, closed until you open it, with what the other nodes put out

![A saved compare run with two mock lanes side by side, one rated four stars with a note and marked Preferred](images/history-compare.png)

**Word diff** and **Sentence diff** compare the output shown for two lanes. With three or four lanes you choose which two.

Each lane has its own rating bar, and the run as a whole has none. **Preferred** marks the lane you would pick. Only one lane can be marked, and clicking it again clears the mark.

## Ratings

Thumbs and stars are saved as you click, and a note shortly after you stop typing. `Not saved` appears by the rating if that fails. The download button saves every rating of every run as one CSV file, with the lane and model for compare lanes. It is in the rating bar, or next to the **Lanes** heading for a compare run. Deleting a run deletes its ratings.

Ratings are saved with the run, so **Export JSON** includes them, along with a compare run's lanes and its **Preferred** mark, and **Import Run** brings them back.

Earlier versions kept ratings in the browser's `localStorage`. The first time you open History in that browser, the whole-run ratings of runs that are in History are copied to the database. The browser's copy is left where it is.

Runs, ratings and templates live in `data/runs.db` on the machine running the app.
