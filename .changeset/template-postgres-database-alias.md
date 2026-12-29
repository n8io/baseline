---
"app": patch
---

The Template's repositories take `PostgresDatabase` directly. They no longer need the `Omit<PostgresDatabase, "transaction">` alias, because `@n8io/baseline-postgres` now hides `transaction`.
