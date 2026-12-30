# lib/batch

Running a workflow once per CSV row.

## Batch runs

`lib/batch/` runs a workflow once per CSV row: `csv.ts`, `columns.ts` (a column fills the Prompt node of the same name), `run-row.ts` / `batch-runner.ts`, `estimate.ts`, `plan.ts` (what the setup dialog and `start()` both check) and `export-csv.ts`. Each row is one `runParallel` call with `errorPolicy: 'skip'`, `reviewPolicy: 'hold'` (the run ends before a Human Review node; it never auto-approves), its own `globalMemory` and `unpaced: true`. `lib/store/batch-store.ts` owns the lifecycle: it works from a snapshot of the graph, sets `batchActive` in the workflow store (which blocks Run and Compare), stops on `onWorkflowReplaced`, and saves to History as it goes (`POST /api/runs` with `batch`, one `POST /api/runs/[id]/rows` per row, then `PATCH`). Batches live in the `batches` and `batch_rows` tables. The demo runs no batches.
