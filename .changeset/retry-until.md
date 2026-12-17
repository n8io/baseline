---
"app": minor
---

`scripts/retry-until.ts` is the one helper that polls: a deadline from `AbortSignal.timeout`, `node:timers/promises` waits that double up to a cap with jitter. `npm-tarballs-wait.ts`, `api-smoke.ts`, `api-check.ts` and `ui-server.ts` use it in place of their own fixed-sleep loops; a Project's own polling script can do the same.
