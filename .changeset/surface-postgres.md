---
"@n8io/baseline-postgres": major
---

Remove `postgresUniqueViolationRead` and `PostgresUniqueViolation`, which nothing called. `postgresErrorIsUniqueViolation(error, constraint)` is the one check for a unique violation.
