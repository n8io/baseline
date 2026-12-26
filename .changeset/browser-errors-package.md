---
"@n8io/baseline-error-tracking": minor
---

Reports errors in the page (#1218). `errorTrackingSentryBrowserCreate` from the new `sentry-browser` entry posts them to a path on your own origin, and `errorTrackingSentryRelayCreate` answers that path: it logs each one without messages, typed values, queries or IP addresses, so any log platform has it, and with a `dsn` sends it to Sentry too.
