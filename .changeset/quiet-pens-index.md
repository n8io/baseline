---
"app": major
---

Every timestamp column holds milliseconds (`timestamp(3) with time zone`), the precision a list cursor carries, and `table-timestamps.test.ts` fails on any other. An owner's list reads an index on `(created_by, created_at, id)`, which replaces the one on `(created_by)`, and the stale archive reads a partial index on the unarchived rows.

In a Project, apply this to each existing table by hand: add `precision: 3` to every `timestamp` column, replace a `<model>_created_by_idx` with the `(created_by, created_at, id)` index, and add the `<model>_updated_at_unarchived_idx` partial index to a Model with a stale archive. Add the new indexes in one migration, then drop the old index and change the types in a second one with its `destructive.md`. The type change rewrites the table under an exclusive lock, so plan it for a large one.
