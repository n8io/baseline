---
"@n8io/baseline-telemetry": patch
---

`telemetryShutdown` now waits for console span and log exports still pending. A span that ended just before shutdown, while the resource's attributes were still resolving (as in a short script), was printed after shutdown resolved, or never.
