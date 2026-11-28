---
"@n8io/baseline-live": patch
---

The once-per-30-s send failure warning and the lazy `baseline.live.sends_failed` counter now come from `sharedWarnThrottle` and `sharedLazy` in `@n8io/baseline-shared`, not a copy shared with cache. Behaviour is unchanged.
