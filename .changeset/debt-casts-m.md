---
"@n8io/baseline-logger": patch
"@n8io/baseline-error-tracking": patch
"@n8io/baseline-telemetry": patch
---

Three internals lose their type casts: `loggerTestRecord` swaps the method with `Reflect.set`, the Error report allowlist copies and trims the event, and `telemetryUseCasesTrace` fills a typed copy of the Use cases. No behavior change.
