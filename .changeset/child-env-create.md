---
"app": patch
---

The Template's tests and `scripts/ui-server.ts` build a child process's env with `childEnvCreate` from `scripts/child-env.ts`, the one place that clears `__VARLOCK_ENV`, and the `varlock-env` Biome plugin fails any other file that spells it.
