---
"@n8io/baseline-postgres": patch
---

`postgresTransactionRun` now rejects when Postgres answers COMMIT with ROLLBACK (`work` caught a failed query and returned ok), instead of returning ok with nothing written.
