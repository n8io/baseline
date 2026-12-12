---
"app": patch
---

Unit tests leave nothing running after the run: `unitEnv` sets `DO_NOT_TRACK=1`, so varlock hands no telemetry to a detached sender, and the seed test kills its child's whole process group at its budget.
