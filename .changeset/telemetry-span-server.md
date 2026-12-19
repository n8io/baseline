---
"@n8io/baseline-telemetry": minor
---

Add `telemetrySpanServerRun` (`/span-server`), a SERVER span that continues a `traceparent` carried in a message body, and `telemetrySpanFailedSet`, which marks the active span failed with an `error.type`.
