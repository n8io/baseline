---
"@n8io/baseline-telemetry": patch
---

`telemetryShutdown` warns only about its own start's exports. An exporter of an earlier start could still report a failed export after that start's shutdown resolved, and the next healthy shutdown warned that its final export failed.
