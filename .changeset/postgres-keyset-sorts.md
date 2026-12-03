---
"@n8io/baseline-postgres": major
---

`postgresKeysetCreate` pages on a list of sorts, then the id. Its options are now `{ after?, idColumn, sorts }`: `sorts` is `PostgresKeysetSort[]` (`{ column, descending, kind }`, first the primary one, at least one), and `after` is `{ id, values }` with one value per sort, in order. The old `descending`, `kind` and `sortColumn` options and `after.value` are gone. `orderBy` runs each sort in turn, then the id in the direction of the last sort. When every sort runs the same way, `where` stays one row-value comparison, `(a, b, id) > ($1, $2, $3)`, which Postgres can use as one index condition. With mixed directions it is the expanded `(a > $1) OR (a = $2 AND b < $3) OR ...`, which it cannot, so index each order a list allows. A value is only ever a bound parameter, and a text value with a NUL now throws a `TypeError` like any other value that does not fit. A `values` list of another length than `sorts` throws a `TypeError` too.

To upgrade: change `{ descending, kind, sortColumn, after: { id, value } }` to `{ sorts: [{ column: sortColumn, descending, kind }], after: { id, values: [value] } }`, and write the next cursor's `values` as a list.
