---
"@n8io/baseline-cache": major
---

Stop a read that began before a write from re-caching the old (or deleted) Model for the whole TTL. `Cache.set` is now `fill`, which writes only when the id holds no entry and was not invalidated in the last `tombstoneMs` (default 5 s); `Cache.delete` is now `invalidate`, which leaves that short tombstone. `CacheStore` drops `delete` and gains `setIfAbsent` (Redis `SET NX`). The Redis store also skips Redis for 5 s after 5 failures in a row, so a hung Redis no longer adds a second to every call.
