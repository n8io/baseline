---
"app": patch
---

CI pulls the Flipt image in its own step with a 60 s limit and starts it with `--pull never`, so a stalled registry blob fails fast with a clear message instead of hanging the integration job.
