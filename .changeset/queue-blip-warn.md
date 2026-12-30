---
"@n8io/baseline-queue": minor
"app": patch
---

A short Postgres blip no longer reaches error tracking (#1409). The queue logs a lost connection as a warning, at most once per 30 s per queue, and one error once Postgres has been unreachable for over 2 minutes. What was an error for any other reason still is, at once. An alert on "Queue error" for a Postgres outage must match "Postgres has been unreachable for over 2 minutes" instead.
