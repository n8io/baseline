---
"@n8io/baseline-queue": patch
---

Corrected the JSDoc on the Consumer and Schedule `run` options: an err Result completes the job like ok and is not retried; a throw is retried, and the last failed attempt on an Event handler holds its key back.
