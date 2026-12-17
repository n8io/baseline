---
"app": patch
---

`piece-check` kills a job that has not ended in five minutes and prints what it had written, so a hung job fails with output instead of sitting silent until the job limit cancels it. `api-smoke --help` is tested in-process.
