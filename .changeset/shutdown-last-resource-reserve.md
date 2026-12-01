---
"@n8io/baseline-shutdown": minor
---

The last resource (telemetry) now keeps the final 1 s before the deadline. A stuck earlier resource, such as a Postgres pool held open by clients, is logged and skipped at that point instead of costing the last resource its turn, so the incident's traces still flush. The overall deadline is unchanged and the exit stays unclean.
