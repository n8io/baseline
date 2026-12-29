---
"app": patch
---

An integration setup hook that boots servers, such as `rollout.test.ts`'s, no longer fails on a slow runner with "Hook timed out in 10000ms": a hook now gets as long as one server boot may take, 20 s. `INTEGRATION_HOOK_TIMEOUT_MS` still overrides it.
