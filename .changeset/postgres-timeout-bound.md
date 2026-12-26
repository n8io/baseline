---
"@n8io/baseline-postgres": patch
---

`postgresTransactionRun` sends the transaction timeout as a bound value (`SELECT set_config($1, $2, true)`) after `BEGIN`, so no statement text holds a literal for a telemetry check to flag. It costs one extra round trip per transaction.
