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

Open the **Batch** tab in the bottom panel and choose **Load dataset**. Pick a file or paste the text. Before you start, the dialog lists the models that live agents will call and a rough upper estimate of the cost. The estimate assumes every reply is as long as the agent's max tokens. An agent with none is assumed to write 4096 tokens, and a model with no limit can write more. Text returned by tools is left out. Empty rows in the file are skipped.

Each agent and judge uses its own Mock or Live setting. Model calls are made from your browser, so keep the tab open until the batch ends.

The batch uses the workflow as it was when you pressed Start. You can keep editing; change a prompt and choose **Run again** to try the same rows with it. Opening another workflow stops the batch.

## Results

| Status | Meaning |
|---|---|
| done | The row ran to the end |
| needs review | The row reached a [Human Review](nodes.md#human-review) node and stopped there. Nothing is approved for you |
| error | A node failed. The other rows carry on |
| cancelled, not run | You stopped the batch |

Click a row to see its inputs and what every node produced. **Export CSV** saves the table.

Rows do not share memory, including [global memory](nodes.md#memory). Each one starts empty. A tool node that sends an HTTP request sends it once per row.

## History

Each batch is one entry in [Run history](history.md), marked **batch**. Rows are saved as they finish, so a batch cut short by closing the tab keeps the finished ones and shows as cancelled.
