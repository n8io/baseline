---
"app": patch
---

The blocked-keys integration test lists the blocked keys in-process and spawns the entry once, so it no longer times out at 5 s on a busy runner. `blocked-keys-run.ts` exports `blockedKeysRunLine`, the line the listing prints for one blocked key.
