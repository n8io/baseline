---
"@n8io/baseline-queue": minor
---

`queueCreate` takes a `now` option, the clock it reads, default `Date.now`. pg-boss is pinned to 12.42.1: a publish rewrites pg-boss's insert, and now throws instead of running a second statement if that text ever differs.
