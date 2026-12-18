---
"@n8io/baseline-live": minor
"app": minor
---

Live streams send an `id:` on every event, open with a `retry:` hint, and answer `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`. `liveStreamCreate` takes `lastEventId` (the request's `Last-Event-ID`) so ids keep rising across reconnects; the Template's foo live route passes it.
