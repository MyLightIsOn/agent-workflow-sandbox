# lib/execution

The runner and the executors. The root `CLAUDE.md` has the execution model; this is what to know before changing the runner or an executor.

## Files

```
lib/execution/
    parallel-runner.ts  # DAG execution engine — waves, branching, pause/resume/cancel, metrics
    node-executor.ts    # NodeExecutor interface + registry; shared ExecutionStatus/RunOptions types
    executors/          # One executor per node type
    events.ts           # ExecutionEventEmitter, log line ids (createLogId, createLogReducer)
    mock-pacing.ts      # How long mock replies, mock judges and nodes that call no model take; typing-out frames
    memory-manager.ts   # MemoryManager class (workflow + global scopes)
    audit-log.ts        # AuditLog class
    levels.ts           # Groups nodes into parallel execution levels
    compare-runner.ts   # N-provider parallel compare runs
    route-evaluator.ts  # Router strategy evaluation (keyword, sentiment, LLM-judge, JSON)
    loop-evaluator.ts   # Loop break condition evaluation
    judge.ts            # Shared by both LLM judges: JUDGE_MAX_TOKENS, empty-reply check
    live-summary.ts     # What going live will call and cost
```

## Streaming Response Handling
When implementing streaming LLM calls:
1. Use `AsyncIterableIterator<string>` for the stream
2. Accumulate tokens in a buffer for complete response storage
3. Append the line once with `log:append` and an `id` from `createLogId(nodeId)`, then replace it with `log:update` using the same id. Never update "the last line": nodes in the same wave run concurrently
4. Add streaming cursor (`▌`) to show active streaming
5. Pass `context.signal` to the provider call and check it (and `executionControl.current`) inside the streaming loop. The runner aborts the signal when the run is cancelled
6. Handle errors by catching and showing error dialog

## Error Recovery Flow
1. When node execution throws error, set `executionState: 'error'` and `executionError: message`
2. Call `setCurrentError({ nodeId, nodeName, message })` to show the error panel (`components/error-dialog.tsx`). It is not modal: the canvas and properties panel stay usable while the run waits, and it can be dragged by its header off a node it covers
3. The runner emits `error-recovery:request` and waits on `errorRecoveryAction.current` (compare mode uses `errorPolicy: 'skip'` and never asks)
4. The error dialog sets `errorRecoveryAction.current`
5. Handle action:
   - **retry**: The node is left un-executed and the next wave runs it again. The runner works from a snapshot of the nodes, so it first asks `engine.getNode` for the node as it is now
   - **skip**: Leave node in 'error', continue to next node (the run is saved to History as `error`, and the console ends with "Done with N skipped error(s)"). A downstream node left with no input at all is not run (`isStarved` in the runner); a Result still runs and reports that nothing reached it
   - **abort**: Reset all nodes, exit execution loop

## Agent Execution Modes
- **Mock Mode**: Returns a scripted or canned response, no API calls, free. A script (`mockResponses`) gives one reply per call in a run, and the last one repeats. It is paced so a run can be watched (`lib/execution/mock-pacing.ts`): a mock agent waits, then types its reply out in the console if Streaming is on, and a mock judge takes a moment; `mockPause` stops with the run's abort signal. A node that calls no model (prompt, result, keyword router, tool and so on: `pacedAsPlainNode`) is held for `nodeMs` (600 ms) by the runner before it does its work, in live runs too, so the canvas shows it running. `tests/setup.ts` turns the waits off for unit tests. A stock reply only says that no model was called (it does not repeat the prompt, which could trip a loop's stop word or a router keyword), so a loop or router downstream needs scripted replies to take a realistic path. Every agent in the built-in templates has a script (`MOCK` in `lib/templates/built-in.ts`)
- **Live Mode**: Calls actual LLM APIs, supports streaming, tracks costs
- Templates always load in mock mode. The Mock / Live switch next to Run sets every agent and LLM judge at once (`setAgentsMode` in the store; `withModelCallMode` / `modelCallMode` say what on a node calls a model)
- Going live goes through `requestLive` in the store, which opens `LiveConfirmDialog` (models, prices, missing keys; content from `summarizeLive` in `lib/execution/live-summary.ts`) unless the user dismissed it for good.
- An LLM judge has a mode too: `judgeMode` on a router, `breakCondition.mode` on a loop, `judge.mode` on a Score node (where unset means mock). In mock it makes no model call (the router takes `mockRoute`, default the first route; the loop never breaks). Unset means live, so a workflow saved before the field existed behaves as it did

## LLM judges

`lib/execution/judge.ts`: the router's and the loop's judges ask for up to `JUDGE_MAX_TOKENS`, since a thinking model spends from the same limit; a live reply with no text fails the node with `The judge model returned no text.` A judge whose provider does not exist, or needs a key and has none, fails the node too. A loop judge's call that fails for another reason is logged and the loop goes on. A Score node's judge is described in `lib/score/CLAUDE.md`

## Tests

`tests/lib/execution/run-path.test.ts` and `tests/lib/store/workflow-store-run.test.ts` drive the same path as the Run button (real executors, a fake LLM provider, every built-in template in mock mode). Extend them when changing the runner, the store's run lifecycle, or an executor.
