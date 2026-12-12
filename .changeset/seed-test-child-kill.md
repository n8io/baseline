---
"app": patch
---

The seed test kills its `node src/seed.ts` child at the child's budget, so a slow seed fails the test instead of leaving the child running after the run.
