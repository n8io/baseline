---
"app": minor
---

Bound the Template's batch work. The stale-archive Schedule archives 1,000 foos per transaction until none are left, so a large backlog no longer outgrows the 5 s transaction cap and kills the run for good. `GET /api/v1/foos/{fooId}/bars` takes `limit` (1 to 100, default 50) and `cursor` and answers `{ items, nextCursor }`, like the foo list. A foo holds at most 1,000 bars: bar 1001 answers 409 `FooBarCap`, which keeps deleting a foo and its bars inside one transaction. The SDK's `barList` takes the new query and `barCreate` can answer 409.

A Project applies this to each context made from foo by hand: `archiveStale` takes `{ before, limit, now }` and the Schedule's Use case loops over batches (see `docs/agents/schedules.md`); a Model with a list route gets the bar list's `limit`, `cursor` and `nextCursor`; a Model that grows without bound gets a per-parent cap returned as a domain error.
