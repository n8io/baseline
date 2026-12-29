---
"@n8io/baseline-live": patch
---

Subscriber errors and failed stream subscribes are each logged at most once per 30 s per hub, with how many went unlogged. `liveHubRedisCreate`'s `now` is now the clock for its log throttles too.
