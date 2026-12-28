# Run history and stats

> **On the demo site:** runs are not saved and there is no History page. The Stats panel still works. See [the demo site](canvas.md#the-demo-site).

After a run, **Stats** in the toolbar opens a panel with latency, token counts and cost per node.

![The Run stats panel with total latency, tokens and cost, and the time each node took](images/stats.png)

Every single (non-compare) run is saved automatically, and so is each [batch run](batch-runs.md), as one entry that opens to its rows. The **History** page shows:

- Totals: number of runs, success rate, total cost, average duration
- Charts of cost over time, status breakdown and most-used models
- A table of runs with search by name and a status filter

![The History page with totals, three charts and the table of runs](images/history.png)

A run is `completed`, `error` (a node failed, even if it was skipped) or `cancelled`.

**View** opens a run's details: its node outputs, the workflow JSON, a rating bar (thumbs, 1–5 stars, a note, CSV download), **Export JSON**, and **Restore Workflow**, which puts the run's workflow back on the canvas. **Import Run** loads a run exported from another machine.

![The details of one run: summary, rating bar, Export JSON, Restore Workflow and node outputs](images/history-detail.png)

Runs and templates live in `data/runs.db` on the machine running the app. Ratings are kept in the browser's `localStorage`.
