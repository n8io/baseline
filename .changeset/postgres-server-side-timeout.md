---
"@n8io/baseline-postgres": minor
"app": patch
---

`postgresPoolCreate` now has Postgres cancel a query past `queryTimeoutMs` (`statement_timeout`), so a slow query stops using the server and its connection stays in the pool; the driver timer runs one second later as a backstop. A connection idle in a transaction for 30 s is ended by Postgres. `postgresTransactionRun` opens a transaction in one round trip. The Template's stale archive skips rows another run holds (`FOR UPDATE SKIP LOCKED`).
