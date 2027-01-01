Safe now: `foo` and `bar` are the Template's example context, with no large deployed table.

- `foo_created_by_idx` is dropped after `foo_created_by_created_at_id_idx`, which leads with the same column, was added in the migration before.
- The timestamps narrow from microseconds to milliseconds, the precision every value the app writes already has (a JS Date). Postgres rounds any finer value, and rewrites the table and its indexes under an exclusive lock.
