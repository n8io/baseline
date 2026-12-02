---
"@n8io/baseline-shared": major
"@n8io/baseline-cache": major
"@n8io/baseline-live": major
"@n8io/baseline-redis": major
---

A store call that times out is now aborted: the client rejects it and drops it if it is not yet sent (one already sent still runs on the server, its reply discarded). `sharedTimeLimit` takes `work` as a function of an `AbortSignal` and aborts the signal with the `TimeoutError`. The Redis cache store and the Redis live hub send each command through `withAbortSignal`, so their Redis clients need that method (a node-redis client has it), and `RedisConnection` now has it too.
