---
"app": patch
---

Integration tests drop finished test databases while the run goes on, so a Project with many tables and tests no longer fills CI's Postgres (#1293).
