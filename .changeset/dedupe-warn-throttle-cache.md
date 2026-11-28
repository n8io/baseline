---
"@n8io/baseline-cache": patch
---

The once-per-30-s store failure warning and the lazy `baseline.cache.store_errors` counter now come from `sharedWarnThrottle` and `sharedLazy` in `@n8io/baseline-shared`, not a copy shared with live. Behaviour is unchanged.
