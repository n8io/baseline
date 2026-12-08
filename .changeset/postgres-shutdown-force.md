---
"@n8io/baseline-postgres": minor
"@n8io/baseline-shutdown": minor
"app": patch
---

`PostgresPool` has `destroy()`, which closes every connection now, one a caller still holds included, and refuses new ones. A `ShutdownStep` takes an optional `force`, used instead of `close` once an intake was still open at the cutoff. The Template's database step forces through `destroy()`, so a request or job stuck past the cutoff no longer holds the pool open until the deadline and spends the telemetry reserve. The exit is still 1. To upgrade a Project: nothing to do.
