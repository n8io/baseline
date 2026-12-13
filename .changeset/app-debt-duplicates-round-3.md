---
"app": patch
---

The Template's production-server, telemetry-leak and Lighthouse budget tests share their setup in `production-server-memory.ts`, `telemetry-leak-journey.ts` and `lighthouse-budget-measure.ts`, so each test file keeps only what it asserts.
