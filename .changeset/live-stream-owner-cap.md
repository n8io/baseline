---
"@n8io/baseline-live": minor
---

`liveStreamCreate` takes an `owner` (such as the Actor's id): past 5 open streams for one owner on an instance it answers 429 `RateLimited` as a problem body with `Retry-After`, and opens nothing.
