---
"app": patch
---

A Server or Worker that an integration test booted ends with the test run, also when a hook times out or the run is killed, so it no longer keeps its ports. Integration tests start at most 12 workers unless `INTEGRATION_MAX_WORKERS` says otherwise, so a machine with many CPUs does not run out of Postgres connections (#1211).
