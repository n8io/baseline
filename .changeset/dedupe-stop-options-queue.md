---
"@n8io/baseline-queue": patch
---

`queueCreate`, `queueMigrate` and `queueSchedulesSync` stop pg-boss with one shared constant instead of three copies of the same literal. Behaviour is unchanged.
