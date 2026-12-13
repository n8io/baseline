---
"app": patch
---

The Template e2e Server now stops within 3 s of SIGTERM or is killed, so a stalled stop no longer outlasts the afterAll hook that waits for it, and a teardown step still running after 1 s is named in the log.
