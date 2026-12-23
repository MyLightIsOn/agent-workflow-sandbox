# Mock mode that looks like a run

## Intent

A mock run finishes in the instant it starts: the running outline never shows and the console fills in one frame, so a visitor (above all on the demo site) sees nothing of what a run looks like. Mock mode should take a little time, the way a live run does.

## Goals

- A mock agent waits a moment, then its scripted reply types out in the console with a cursor, as a live streamed reply does. With the agent's Streaming box off it waits and shows the reply whole.
- A mock LLM judge on a router or loop takes a short moment.
- Cancel stops it at once.

## Non-goals

- Pacing for nodes that call no model (prompt, document, chunker, tools, memory, result).
- A setting in the UI for the speed.

## Anti-goals

- Mock output that could be mistaken for a model's: the line keeps its `[MOCK]` label throughout.
- Slow unit tests.

## Approaches

1. **Simulated streaming (chosen).** Closest to a real run.
2. A fixed pause, then the reply at once. Smaller, but the console still jumps.

## Design

- `lib/execution/mock-pacing.ts` holds the timings (`DEFAULT_MOCK_PACING`: 600 ms before a reply, up to 1800 ms typing at 8 ms a character in 40 ms steps, 500 ms for a judge), `typingFrames`, and `mockPause`, which rejects with "Execution cancelled" when the run's signal aborts.
- The agent executor's mock branch appends one console line and updates it by id; memory is written when the reply is complete.
- The router and loop executors pause before a mock judge's answer. A loop does not pause before its first pass.
- `tests/setup.ts` turns the waits off for unit tests; `tests/lib/execution/mock-pacing.test.ts` turns them on with fake timers.
- Applies wherever mock mode runs, not only in the demo.
