# Batch runs

Run a workflow once for each row of a CSV file, to judge a prompt or a model on more than one input.

Batch runs are not available on the demo site.

## Preparing the data

The first line names the columns. A column fills the Prompt node with the same name (the case must match).

```
Question,Tone
"How do refunds work?",friendly
"Where is my order?",formal
```

- A Prompt node with no column keeps the text it has on the canvas.
- A column that matches no Prompt node is ignored. At least one column has to match.
- The workflow needs a Result node: the table shows what reaches each one.
- Up to 200 rows.

## Running

Open the **Batch** tab in the bottom panel and choose **Load dataset**. Pick a file or paste the text, then choose how many rows run at once (1 to 10, 3 unless you change it). Press **Start**. Text pasted into the dialog is lost if you close it without starting.

Empty rows in the file, and empty columns with no name, are skipped. The file must be separated by commas: some spreadsheets save CSV with semicolons, and the dialog says so.

![The Run a dataset dialog with four rows pasted in, the matched column, the cost estimate and the Start button](images/batch-setup.png)

## Cost estimate

Before you start, the dialog lists the models that live agents and judges will call, and a rough upper estimate of the cost. Treat it as a ceiling, not a prediction. It can be many times the real cost, because it:

- assumes every reply is as long as the agent's [max tokens](nodes.md#agent) allows, and 4096 tokens for an agent with none set
- counts every branch of a router, although each row takes only one
- counts every pass a loop is allowed, although it may stop early

It can also be too low. A model with no output limit can write more than 4096 tokens, text returned by tools is not counted, and neither is text read from memory. A model with no known price is named and left out.

To get a closer figure, set **Max Tokens** on each agent, or run two or three rows first. While a batch runs, the tab shows a **Projected total** worked out from the rows finished so far, and afterwards the **Total**. Amounts under $0.0001 are shown as `<$0.0001`.

## Models and warnings

Each agent keeps the model it already has. Changing the [default model](canvas.md#default-model) in Settings does not change agents on the canvas, so check the models the dialog lists before you start.

The dialog will not start a batch when:

- no column matches a Prompt node
- two Prompt nodes have the name of a column
- the workflow has no Result node
- a live model has no API key, or its provider does not exist

Each agent and judge uses its own Mock or Live setting. Model calls are made from your browser, so keep the tab open until the batch ends.

The batch uses the workflow as it was when you pressed Start. You can keep editing; change a prompt and choose **Run again** to try the same rows with it. Opening another workflow stops the batch.

## Results

| Status | Meaning |
|---|---|
| done | The row ran to the end |
| needs review | The row reached a [Human Review](nodes.md#human-review) node and stopped there. Nothing is approved for you |
| error | A node failed, or a router found no route and has no default. The other rows carry on. There is no automatic retry, for rate limits either: use **Run again** |
| cancelled, not run | You stopped the batch |

![The Batch tab after a run, with one table row per input showing its status, results, time, tokens and cost](images/batch-results.png)

Click a row to see its inputs, its scores with their reasons, and what every node produced. **Export CSV** saves the table. A value that a spreadsheet would run as a formula (starting with `=`, `+`, `-` or `@`) is exported with a `'` in front, so `-5` becomes `'-5`.

### Scores

A workflow with [Score nodes](nodes.md#score) gets one more column for each of them, after the results. A cell reads `Pass`, `Fail` or a number from 1 to 5. The column's header counts the rows that passed, for example `Tone · 7 of 9 passed`, and ends in `mock` when a mock judge gave any of the scores.

A cell is empty when the row never reached the Score node (an error earlier on, or a stop at Human Review) and when the judge gave [no score](nodes.md#score). Empty cells are not counted in the header.

Two Score nodes with the same name are numbered, for example `Tone` and `Tone (2)`.

The CSV has two columns for each Score node: `<name> score` and `<name> reason`. The score column's name ends in `(mock)` when a mock judge gave the scores.

A live judge is called once for every row, and the [cost estimate](#cost-estimate) counts it.

A row stops before the whole step that holds a Human Review node, so a branch running alongside the review has no result for that row.

Rows do not share memory, including [global memory](nodes.md#memory). Each one starts empty. A tool node that sends an HTTP request sends it once per row.

## History

Each batch is one entry in [Run history](history.md), marked **batch**. Rows are saved as they finish, so a batch cut short by closing the tab keeps the finished ones and their cost, and shows as cancelled. Rows that were still running are not saved, although their model calls may have been billed. A batch with any failed row shows as `error`. Scores are saved with their rows, and the **Score** column of the History table counts them over the whole batch. In History, a batch in which no row was scored has no score columns.
