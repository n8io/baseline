---
"@n8io/baseline-analytics": minor
---

`analyticsMixpanelCreate` now batches up to 50 events per request (flushed every second, when full and on `close()`), keeps at most 4 requests open, and skips sends through a breaker while Mixpanel keeps failing. A batch that finds no free request, or the breaker open, is dropped and counted; the drops log as one warn per 10 s that carries the count.
