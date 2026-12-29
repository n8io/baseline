---
"@n8io/baseline-postgres": patch
---

Breaking: `PostgresDatabase` has no `transaction`, in its type or at runtime. Open a transaction with `postgresTransactionRun` and build the database from the client it hands your work: `postgresDatabaseCreate(pgClient)`.
