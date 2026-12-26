---
"@n8io/baseline-error-tracking": minor
---

Reports errors in the page (#1218). `errorTrackingSentryBrowserCreate` from the new `sentry-browser` entry posts them to a path on your own origin, and `errorTrackingSentryRelayCreate` answers that path and sends them on to Sentry without messages, typed values, queries or IP addresses.
