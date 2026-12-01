---
"@n8io/baseline-postgres": minor
---

Add `postgresBatchRun`, which runs a bounded statement in its own transaction again and again until a batch changes fewer rows than `batchSize` (default 1000), and stops before the next batch when its `AbortSignal` aborts. Each batch stays far under the 5 s transaction cap, and a crash keeps the batches already committed.
