# Data rules

Read when touching a table, a repository, a list, a migration, SQL or a cached read.

- Postgres 17 or newer.
- Drizzle stays on the pinned 1.0 rc until 1.0 GA, because the `migrations/<ts>_<name>/` folder format needs 1.x. Move to GA when it ships.
- Change schemas with expand then contract. A rename is an added column in one release and a dropped one in a later release.
- Run `pnpm codegen` after editing a table file, and before running a new table's Postgres tests (they migrate from `migrations/`). Name the migration with `pnpm codegen --name <slug>`. A PR may only add folders under `migrations/`.
- Split drops and adds into two migrations: add in one, drop (with its `destructive.md`) in a later one.
- On a migration conflict, delete your migration, rebase and run `pnpm codegen` again. Never use `--fix-conflicts` or `--hints`.
- Destructive SQL (`DROP`, `RENAME`, `ALTER COLUMN ... TYPE`, `SET NOT NULL`, `TRUNCATE`) needs a `destructive.md`. Adding one is a stop-and-ask. The file is `migrations/<folder>/destructive.md` and says why the change is safe now; CI's `check` job fails a new `migration.sql` with `DROP TABLE`, `COLUMN`, `SCHEMA`, `INDEX`, `CONSTRAINT`, `TYPE`, `VIEW` or `SEQUENCE`, `RENAME`, `ALTER COLUMN ... TYPE`, `SET NOT NULL` or `TRUNCATE` and no such file.
- A timestamp column is `timestamp("created_at", { precision: 3, withTimezone: true })`: a keyset cursor is written from a JS Date, which holds milliseconds, so a finer column would page a row twice or skip it. `table-timestamps.test.ts` fails on any other, in every `<model>-table.ts`.
- `docs/schema.md` lists every table, column and index. It is generated: run `pnpm schema-doc` after a table change (a test fails when it is stale). Read it before writing a query or a migration.
- `pnpm migration-lint` (CI runs it on each new `migration.sql`) fails a `CREATE INDEX` or `ADD COLUMN ... NOT NULL` without a default on a table the file does not create, an `ADD CONSTRAINT` foreign key or check without `NOT VALID`, `ADD CONSTRAINT ... UNIQUE` or `PRIMARY KEY`, `SET NOT NULL`, a column type change, `TRUNCATE`, and an `UPDATE` or `DELETE` without `WHERE`; each finding says the fix. Drizzle runs all pending migrations in one transaction, so it also fails a `VALIDATE CONSTRAINT` added since `origin/main` with its `ADD CONSTRAINT`: validate in a later release (the lint compares one PR, so an add and a validate merged separately before one deploy still pass). A reviewed exception is a line `-- migration-lint-allow: <rule> <reason>` in the file (rules: `index-lock`, `not-null-no-default`, `constraint-validate`, `constraint-unique`, `set-not-null`, `column-type`, `truncate`, `validate-same-release`, `unbounded-write`). `CREATE INDEX CONCURRENTLY` cannot run in Drizzle's migration transaction, so index a live table in the migration that creates it. When the table is new in the same PR, delete the PR's migrations and run `pnpm codegen` once, which puts the index beside its table. When the table is on main but no deploy has run it, allow the rule and say so: `-- migration-lint-allow: index-lock no deploy has this table yet`.
- To look at data, use the read-only role: `postgres://agent_readonly:agent_readonly@localhost:<POSTGRES_HOST_PORT>/baseline` (the port is in `.env.schema`). `deploy/postgres/agent-readonly.sql` creates it when compose first makes the volume (`pnpm dev:reset` then `pnpm dev` on an older one); it reads every table and writes nothing, and a test proves it. An agent never uses the app role and never connects to production; a production question is answered from logs, traces and a person's own query.
- Tables hold UUIDs; code and the API speak prefixed ids (`invoice_…`). `postgresIdColumnCreate("invoice")` converts at the column; in raw values use `idToUuid` and `idFromUuid` from `@n8io/baseline-id`.
- No foreign keys across bounded contexts. Store another context's id as a plain indexed `uuid` column.
- Between two Models of one context a foreign key is fine, without `onDelete: "cascade"`: a cascade deletes the other Model past its rules and Events, so its own Use case deletes it. `cascade` is for the rows a Model owns, such as its list ([child-list.md](child-list.md)).
- Do not use `sql.raw` in `adapters/outbound/`.

## Lists

A list pages by keyset: `cursorDecode` reads the cursor, `postgresKeysetCreate` (Postgres) or `cursorMemoryPage` (memory) takes the page after it, and `cursorEncode` writes the next one (see a context's `adapters/outbound/` repositories). A cursor that does not decode reads as none: the first page.

A list's `sort` is an ordered list of fields, `["-updatedAt", "name"]` ([ADR 0015](https://github.com/n8io/baseline/blob/main/docs/adr/0015-a-list-sorts-by-an-ordered-list-of-fields.md)). The id is always the last tie-breaker, in the direction of the last sort.

- Build the schema with `sortListSchemaCreate({ fallback, fields })` (`src/sort-list.ts`): an enum of each field and `-field`, at least one, at most one per field, the default when left out. A repository reads each value with `sortListParse(value, fields)`, which gives the field from your own list, then looks it up in one fixed record per adapter: field to column and kind in Postgres, field to kind and value getter in memory (`<model>-repository.postgres.ts` and `.memory.ts`). Never build SQL from the sort string, never `sql.raw`, never cast the string to a field.
- Every sort field is a `NOT NULL` column. Each field you allow is contract: narrowing the enum is a breaking change.
- Give each sort the `CursorKind` of its column: `integer` for an `integer` column, so a cursor with a fraction or past int4 reads as none: the first page, not a 500. `number` is for `real` and `double precision`. Sort on an `integer` column, not `smallint`: `postgresKeysetCreate` refuses kind `integer` on any other column.
- A cursor holds `{ id, kinds, sort, values }`: one kind and value per sort, and the list's own `sort` that wrote it. Pass `sort: input.sort` to `cursorDecode`, `cursorEncode` and `cursorMemoryPage`; a list with one fixed order leaves it out everywhere. `cursorDecode` reads any other cursor as none: another field or direction, other kinds, another number or order of them, a wrong value type or a NUL in text.
- Every cursor value and id is a bound parameter. A hostile cursor is data: it reaches `postgresKeysetCreate` only after `cursorDecode`, and the keyset never writes a value into SQL text.
- When every sort runs the same way, the keyset is one row-value comparison, which Postgres can use as one index condition. With mixed directions it is the expanded `OR` form, which it cannot. An allow-list of n fields permits many orders and only some have an index: on a large table allow only the fields whose orders you index, or narrow the enum.
- Index every sort you allow, ending in the id, in the order `postgresKeysetCreate` writes its `ORDER BY`: `(created_at, id)`, and a text column as `(name COLLATE "C", id)` (in Drizzle, ``index(...).on(sql`${t.name} COLLATE "C"`, t.id)``). A list scoped to an owner leads with the owner's column: `(invoice_id, created_at, id)`. A table's `<table>.postgres.test.ts` runs `EXPLAIN` with sequential scans, bitmap scans and sorts off and expects each index by name.
- Build every Model text field from `textSchema` (`src/text-schema.ts`), which refuses a NUL (Postgres would answer a 500), and a list's `cursor` from `cursorSchema` (`src/cursor-schema.ts`), which caps its length: a longer cursor answers 400. A time zone field is `timeZoneSchema` (`src/time-zone-schema.ts`), an IANA name such as `America/New_York`. It is also where a check that can only throw goes: `domain/` has no `try` (A27), so the `catch` sits in the shared schema.
- The repository contract test pages single sorts and sorts of two and three fields, mixed directions included, with `cursorTestPagesCheck` (`src/cursor-test-pages-check.ts`): it takes a list of sort orders, each a list of sort strings, on items with ties on the sort values, so the later sorts and the id tie-break count.

## Locking and limits

A transaction alone does not stop a lost write: two transactions can read the same row, and the later write undoes the earlier one. Under Postgres's READ COMMITTED:

- Read a row you will write back through the repository's `findByIdForUpdate` (Drizzle `.for("update")`) inside the transaction, as the update and delete Use cases `pnpm model-create` writes do. A concurrent write then waits until you commit. Lock several rows in id order (`.orderBy(asc(table.id)).for("update")`), so two transactions cannot deadlock.
- A limit across rows (at most N per owner) has no row to lock: take `postgresAdvisoryLockTake(db, "<model>:<owner id>")` first, then count and insert.
- Change a counter with one statement (``set({ count: sql`${table.count} + 1` })``), never read, add and write back.
- A write that finds its row gone (deleted since the read) returns the Model's NotFound error, never throws: the route answers 404, not 500.
- A repository error the Use case knows cannot happen (a save of an invoice's lines that changes no unique column) is a bug, not an outcome: `throw new Error(...)` directly under a one-line `// unreachable: <why>`, the one throw A27 allows. The request then fails with a 500 and an Event handler's Event retries and holds its key; an `err` would complete the Event with nothing changed.
- Postgres takes at most 65,535 bind parameters per statement: chunk a fan-out insert (rows × columns) under it.
- Two paths that lock the same rows in different orders deadlock, and Postgres aborts one: every path that locks them (Use cases, Event handlers, Schedules) locks in id order.
- A race test forces the interleaving with `postgresTestInterleave` from `@n8io/baseline-postgres/testing` and fails with the lock removed; check that before you merge (copy the `<model>-update.postgres.test.ts` that `pnpm model-create` writes).

## A Model with a child table

When a Model owns a list (an invoice's lines), keep both tables in the Model's one `adapters/outbound/<model>-table.ts`. The root repository loads and saves the whole Model, and no other port touches the child table. [child-list.md](child-list.md) has the full code to copy: the tables, both reads, the save, the API and the tests.

## Cached reads

With the `cache` piece, a Model's get Use case reads through its cache port, and a change clears the entry through its Event: the update, delete and archive Use cases publish `<model>.updated` or `<model>.deleted` in their transaction, and the cache's Event handler (`adapters/inbound/<model>-cache-handlers.ts`) calls the clear Use case on the Worker ([pieces.md](pieces.md#the-cache)). Nothing clears inline after commit, so a process that dies after the commit loses nothing.

- A cached read can be stale. Between the commit and the Worker handling the Event (normally well under a second, longer when the Worker is behind) another process may serve the old value; the clear leaves a short block on fills (5 s), so a read that began before the change cannot put the old value back. When Redis is down for the clear, the Event handler does not fail and the old value lives until the entry expires, 60 s by default. For a value that cannot be that stale, pass a shorter `ttlMs` to `cacheCreate` in `adapters/outbound/index.ts`, or leave it out of the cache.
- On `memory://` no Worker runs, so Events are recorded and never handled: the cache keeps nothing there (every get reads the repository) and live updates are not sent. A test hands the committed Events to the handlers itself, with `queueTestConsumerRun`.
- A cache or live update that fails never fails the Use case: the Packages log and count it (`baseline.cache.store_errors`, `baseline.live.sends_failed`), so do not wrap those calls in a catch.
