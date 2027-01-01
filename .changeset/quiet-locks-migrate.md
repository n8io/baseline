---
"app": major
---

`pnpm migration-lint` now fails, on a table the migration does not create, adding a `UNIQUE` or `PRIMARY KEY` constraint (`constraint-unique`), `SET NOT NULL` (`set-not-null`), a column type change (`column-type`) and `TRUNCATE` (`truncate`). It also fails a `VALIDATE CONSTRAINT` added with its `ADD CONSTRAINT` in the same new migrations (`validate-same-release`), since Drizzle runs all pending migrations in one transaction: move it to a later release. A reviewed exception is a `-- migration-lint-allow: <rule> <reason>` line. `app-ci.yml` also asks for a `destructive.md` beside a new migration with `TRUNCATE`.
