---
"@n8io/baseline-redis": patch
---

The Redis client logs its errors at most once per 30 s, with how many went unlogged, so an outage is not one line and one error report per attempt.
