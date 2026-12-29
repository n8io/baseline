---
"@n8io/baseline-logger": minor
"@n8io/baseline-telemetry": patch
---

A DOMException logs as `TimeoutError` or `AbortError` (also the `error.type` on spans), not `DOMException`. Fields ending in `cacheUrl`, `databaseUrl`, `migrateUrl`, `dsn` or `sshKey`, in any case or spelling such as `CACHE_URL`, are redacted. The README now says redaction stops at six levels and at a class's own `toJSON`.
