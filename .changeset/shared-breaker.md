---
"@n8io/baseline-shared": minor
---

Add `sharedBreakerCreate`, a consecutive-failure circuit breaker (closed, open for a cool-down, one half-open probe) with an injectable clock, for optional dependencies that an outage would make slow.
