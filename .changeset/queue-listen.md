---
"@n8io/baseline-postgres": minor
"@n8io/baseline-queue": minor
"app": minor
---

Postgres now tells a Worker about each new job, so it starts at once instead of at the next 2 s poll, and an idle Worker polls every 30 s instead of every 2 s. A Worker holds one more Postgres connection, beside `DATABASE_POOL_MAX`: count it against `max_connections`. Behind PgBouncer in transaction mode nothing changes: the Worker logs one warning at boot and polls every 2 s. `@n8io/baseline-postgres` pools have a new `listen(channel, handlers)` (#1217).
