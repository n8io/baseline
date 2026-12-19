---
"@n8io/baseline-shared": minor
---

Add `sharedPromiseIgnoreFailure({ promise, reason })`, which returns a promise that never rejects and takes a required `reason` that says why ignoring the failure is safe. It is the one way a Package drops a failure the `no-swallowed-catch` lint rule would otherwise ban.
