---
"@n8io/baseline-queue": patch
---

Corrected the JSDoc on a queue run function: an err Result completes the job like ok and is not retried; a throw is retried, and the last failed attempt on a Consumer holds the key back.
