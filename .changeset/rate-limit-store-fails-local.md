---
"app": minor
---

The Redis rate limit store no longer fails open. When Redis errors, a request is counted by a per-process `MemoryStore` (still logged at most once a minute), so `/auth/*` keeps a brute-force limit instead of none. With several instances the limit is per instance until Redis answers again.
