---
"app": patch
---

The integration job's Postgres service keeps its data in memory (`--tmpfs`), so the checkpoint that `DROP DATABASE` forces no longer waits on the runner's disk.
