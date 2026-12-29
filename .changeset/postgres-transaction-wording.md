---
"@n8io/baseline-postgres": patch
---

The `PostgresDatabase` doc comment no longer calls `postgresTransactionRun` the only way to open a transaction, only the way this package opens them, with the public `transaction()` hidden.
