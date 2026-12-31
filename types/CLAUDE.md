# types

Each node type has its own data structure here, and the other files hold what is saved or measured:
- `types/prompt.ts` - PromptData (name, text)
- `types/document.ts` - DocumentData (name, content, fileName, fileType, fileSize)
- `types/chunker.ts` - ChunkerData (name, strategy, chunkSize, overlap)
- `types/agent.ts` - AgentData (name, model, prompt, systemPrompt, mode, mockResponses, streaming, temperature, maxTokens, and the saved prompt versions: `promptVersions`, oldest first, and `promptVersion`, the number the fields were last saved as or restored from), PromptVersion (id, number, prompt, systemPrompt, savedAt, note)
- `types/tool.ts` - ToolData (name, kind, config)
- `types/router.ts` - RouterData (name, strategy, routes, executionState)
- `types/loop.ts` - LoopData (name, maxIterations, breakCondition, executionState)
- `types/memory.ts` - MemoryData (name, scope, mode, keys)
- `types/human-review.ts` - HumanReviewData (name, instructions, mode, multiReview settings)
- `types/output.ts` - OutputData (name, preview)
- `types/score.ts` - ScoreData (name, mode, rules, judge, and the run state `lastScore` / `scoreError`), Score (what one Score node gave), StoredScore (a Score with the lane and batch row it belongs to, `-1` for neither), ScoreSummary (a run's scores for the History table)
- `types/run.ts` - StoredRun, StoredRunOutput (run history persistence)
- `types/annotation.ts` - Annotation: a rating as it was kept in `localStorage`, read only to copy it to the database
- `types/compare-run.ts` - CompareLane, LaneOutput, LaneVersion (what a lane of a version compare ran; a lane without `version` is a model lane), Rating, RatingPatch, `WHOLE_RUN` (saved compare runs and ratings)
- `types/stats.ts` - NodeStats, RunStats (observability). `RunStats.nodes` has one entry per execution, so a node in a loop appears once per pass; an execution of a Score node that gave a score carries it as `score`; `groupNodeStats` (`lib/stats/group-node-stats.ts`) folds them into one row per node for display. `totalLatencyMs` is the elapsed time of the run, and `waitingMs` is the part of it spent paused or at the error panel (History durations leave it out)
