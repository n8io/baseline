---
"@n8io/baseline-queue": patch
---

Corrected the JSDoc on a Consumer's and a Schedule's `run`: an err Result completes the job and it never runs again; only a throw is retried, and on a Consumer the last failed attempt holds the key back.
