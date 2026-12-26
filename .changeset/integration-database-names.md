---
"app": patch
---

Integration databases are named from letters only (`test_<run>_<random>`), so a Postgres span that carries the name no longer reads as an id to the telemetry hygiene test.
