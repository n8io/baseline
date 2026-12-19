---
"app": minor
---

Add the `no-swallowed-catch` lint rule, which bans `.catch(() => undefined)` and its look-alikes; where an error truly must be ignored, wrap the promise in `sharedPromiseIgnoreFailure({ promise, reason })` from `@n8io/baseline-shared`. The Template's own swallowed catches are updated.
