---
"@n8io/baseline-logger": minor
---

Adds `@n8io/baseline-logger/testing` with `loggerTestRecord({ logger, method, callThrough? })`, which swaps one level of a logger for a recorder until the `using` block ends. Packages copied it for their own tests; they now share it.
