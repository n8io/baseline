---
"app": patch
---

The blocked-keys integration test no longer spawns the entry: the memory-database guard moved into `blockedKeysRun`, which now takes a queue or `"memory"`, so the test runs it in-process instead of paying the whole preload (varlock, the loader hook, telemetry) and timing out at 5 s on a busy runner. `src/blocked-keys.ts` passes the queue through unchanged.
