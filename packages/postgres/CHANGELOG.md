# @n8io/baseline-postgres

## 10.0.0

### Major Changes

- d976e19: Breaking: `PostgresDatabase` has no `transaction`, in its type or at runtime. Open a transaction with `postgresTransactionRun` and build the database from the client it hands your work: `postgresDatabaseCreate(pgClient)`.

### Patch Changes

- b2361b2: `postgresTransactionRun` now rejects when Postgres answers COMMIT with ROLLBACK (`work` caught a failed query and returned ok), instead of returning ok with nothing written.
- Updated dependencies [8aa967e]
- Updated dependencies [6ddc72b]
- Updated dependencies [c7a9029]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0
  - @n8io/baseline-logger@6.1.0

## 9.3.0

### Minor Changes

- 54f822c: Postgres now tells a Worker about each new job, so it starts at once instead of at the next 2 s poll, and an idle Worker polls every 30 s instead of every 2 s. A Worker holds one more Postgres connection, beside `DATABASE_POOL_MAX`: count it against `max_connections`. Behind PgBouncer in transaction mode nothing changes: the Worker logs one warning at boot and polls every 2 s. `@n8io/baseline-postgres` pools have a new `listen(channel, handlers)` (#1217).

## 9.2.1

### Patch Changes

- bf0389e: `postgresTransactionRun` sends the transaction timeout as a bound value (`SELECT set_config($1, $2, true)`) after `BEGIN`, so no statement text holds a literal for a telemetry check to flag. It costs one extra round trip per transaction.

## 9.2.0

### Minor Changes

- cf998c0: Log one info line when the Postgres pool is created, the Redis client connects and the Queue starts, so a boot shows what each Package opened (no URLs).

### Patch Changes

- cf998c0: Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.

## 9.1.1

### Patch Changes

- 8b67c38: Log a failure that was swallowed (queue settle, worker stop and blocked-key check, live late subscribe, postgres pool end, LaunchDarkly provider close) through the Package's logger; every remaining ignored failure goes through `sharedPromiseIgnoreFailure`, which says why it is safe.
- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0
  - @n8io/baseline-logger@6.0.0

## 9.1.0

### Minor Changes

- 5898c94: `postgresPoolCreate` now has Postgres cancel a query past `queryTimeoutMs` (`statement_timeout`), so a slow query stops using the server and its connection stays in the pool; the driver timer runs one second later as a backstop. A connection idle in a transaction for 30 s is ended by Postgres. `postgresTransactionRun` opens a transaction in one round trip.

### Patch Changes

- 1c4bfa2: Internal cleanup: fewer type casts and simpler functions, with no change in behavior.
- Updated dependencies [93e7ad4]
- Updated dependencies [b43cf6e]
- Updated dependencies [67bc19e]
- Updated dependencies [081d250]
- Updated dependencies [ef61a96]
  - @n8io/baseline-logger@5.0.1
  - @n8io/baseline-shared@1.1.2
  - @n8io/baseline-id@3.0.3

## 9.0.0

### Major Changes

- 890a574: Remove `postgresUniqueViolationRead` and `PostgresUniqueViolation`, which nothing called. `postgresErrorIsUniqueViolation(error, constraint)` is the one check for a unique violation.

### Patch Changes

- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
  - @n8io/baseline-logger@5.0.0

## 8.1.0

### Minor Changes

- 550802a: `PostgresPool` has `destroy()`, which closes every connection now, one a caller still holds included, and refuses new ones. A `ShutdownStep` takes an optional `force`, used instead of `close` once an intake was still open at the cutoff. The Template's database step forces through `destroy()`, so a request or job stuck past the cutoff no longer holds the pool open until the deadline and spends the telemetry reserve. The exit is still 1. To upgrade a Project: nothing to do.

## 8.0.0

### Major Changes

- 6962a6b: `postgresKeysetCreate` pages on a list of sorts, then the id. Its options are now `{ after?, idColumn, sorts }`: `sorts` is `PostgresKeysetSort[]` (`{ column, descending, kind }`, first the primary one, at least one), and `after` is `{ id, values }` with one value per sort, in order. The old `descending`, `kind` and `sortColumn` options and `after.value` are gone. `orderBy` runs each sort in turn, then the id in the direction of the last sort. When every sort runs the same way, `where` stays one row-value comparison, `(a, b, id) > ($1, $2, $3)`, which Postgres can use as one index condition. With mixed directions it is the expanded `(a > $1) OR (a = $2 AND b < $3) OR ...`, which it cannot, so index each order a list allows. A value is only ever a bound parameter, and a text value with a NUL now throws a `TypeError` like any other value that does not fit. A `values` list of another length than `sorts` throws a `TypeError` too.

  To upgrade: change `{ descending, kind, sortColumn, after: { id, value } }` to `{ sorts: [{ column: sortColumn, descending, kind }], after: { id, values: [value] } }`, and write the next cursor's `values` as a list.

## 7.1.1

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0

## 7.1.0

### Minor Changes

- 6f21677: Add `postgresBatchRun`, which runs a bounded statement in its own transaction again and again until a batch changes fewer rows than `batchSize` (default 1000), and stops before the next batch when its `AbortSignal` aborts. Each batch stays far under the 5 s transaction cap, and a crash keeps the batches already committed.

### Patch Changes

- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0

## 7.0.1

### Patch Changes

- 126f764: The package's logger is now built on its first use, not when the module loads, so a bad `LOG_LEVEL` no longer throws at import. The same `TypeError` is thrown by the first call that needs the logger.
- 6b596a6: The package's default logger now comes from `@n8io/baseline-logger`'s `loggerDefaultCreate`. Behaviour is unchanged: the logger is built on its first use, and a bad `LOG_LEVEL` throws the same `TypeError` there.
- Updated dependencies [8a03afb]
- Updated dependencies [b3a3a95]
- Updated dependencies [6b596a6]
- Updated dependencies [39c8e87]
  - @n8io/baseline-shared@0.1.2
  - @n8io/baseline-logger@4.1.0

## 7.0.0

### Major Changes

- d1b6987: `PostgresPool` and `PostgresClient` are no longer pg's `Pool` and `PoolClient`. `PostgresClient` is a Package-owned type with `query(text, values?)`; `PostgresPool` adds `connect()`, `end()` and `[Symbol.asyncDispose]`. Code that read the driver's own state (`options`, `idleCount`, `emit`) or called other pg methods on them moves to an adapter that builds its own pool. `postgresTransactionRun`'s `work` receives a `PostgresClient`, and `PostgresTransactionRunPool.connect()` returns the new `PostgresTransactionRunConnection`.

  New: `postgresDatabaseCreate(pgClient)` returns a Drizzle `PostgresDatabase` on a pool or a transaction's client. Replace `drizzle({ client: pgPool })` and `drizzle({ client: pgClient })` from `drizzle-orm/node-postgres` with it, and `NodePgDatabase` in signatures with `PostgresDatabase`. The `vendor` option keys are unchanged.

### Minor Changes

- 9371630: `postgresTransactionRun` takes any `pgPool` with `connect()` that returns a `PostgresClient`, named `PostgresTransactionRunPool`, instead of requiring a full `PostgresPool`. A `PostgresPool` still fits.
- 0a1b36a: `@n8io/baseline-redis`: `RedisClient` is now a Package-owned type, `RedisConnection` plus `AsyncDisposable`, that lists only the commands the cache store and the live hub send and the lifecycle calls; it is no longer node-redis's `RedisClientType`. Code that ran another command on it (`ping`, `clientList`) moves to an adapter that builds its own client. `RedisClientVendorOptions` is no longer exported; write the `vendor` object inline in `src/redis-open.ts`.

  `@n8io/baseline-postgres`: `PostgresPoolVendorOptions` and `PostgresMigrateVendorOptions` are no longer exported; write the `vendor` object inline in `src/connections.ts` and `src/migrate.ts`, or take `NonNullable<PostgresPoolOptions["vendor"]>`. `PostgresPool` and `PostgresClient` still are pg's types, because Drizzle's `drizzle({ client })` takes only those.

### Patch Changes

- Updated dependencies [0202e13]
- Updated dependencies [f89d502]
  - @n8io/baseline-shared@0.1.1
  - @n8io/baseline-logger@4.0.0

## 6.0.1

### Patch Changes

- 64b75db: Share the helpers the Packages each wrote their own copy of, through the new `@n8io/baseline-shared`.
  - shared: new Package with the timeout race (`sharedTimeLimit`, `sharedTimeRace`), the integer option check (`sharedIntegerAssert`), the 2147483647 timer limit, the server keep-alive timeouts and the Postgres connection checks. It has no dependencies and is for the Packages, not for a Project.
  - redis, cache, live, feature-flags: use the one timeout race instead of six hand-written ones.
  - cache, feature-flags, health, queue, postgres, shutdown, sdk: option errors now come from one formatter, so a bad number reads `<function>: <option> must be a whole number from 1 to N, found X` (or `, N or more`); the same inputs still throw a `TypeError`.
  - health, http: one owner for the 65 s keep-alive; `httpServerKeepAlive` is unchanged.
  - queue, postgres: one copy of the Postgres URL and TLS checks.
  - sdk: ky does the waiting on `Retry-After` and rate-limit headers; the hand-written backoff and header parsing are gone. A wait that runs past `totalTimeoutMs` now ends in the `TimeoutError` instead of resolving the 429 or 503 at once.
- Updated dependencies [64b75db]
  - @n8io/baseline-shared@0.1.0

## 6.0.0

### Major Changes

- 93cba39: `postgresUniqueViolationIs` is renamed `postgresErrorIsUniqueViolation`, so a predicate reads model first, then `Is`. To upgrade, rename the import and each call.

## 5.5.0

### Minor Changes

- d5953b6: `PostgresMigrateOptions` takes `connectTimeoutMs` (default 3000), so the refusal of `vendor.connectionTimeoutMillis` now points at an option that exists. postgresPoolCreate, postgresMigrate and postgresTransactionRun refuse a duration above 2147483647, postgresKeysetCreate refuses an unknown `kind`, and every bad-option message ends `found X`. The id column error reads `postgresIdColumnCreate: value must be a <prefix> id`. Each options field has a doc comment.
- 3e45f69: Exported types and functions take and return readonly arrays (columns, values, orderBy), so a caller's array is never edited and an array a Package returns cannot be. A mutable array a caller passes in still compiles; code that edits a returned array, or hands it to a function that wants `T[]`, copies it first.

### Patch Changes

- Updated dependencies [d5953b6]
- Updated dependencies [f0993b4]
  - @n8io/baseline-logger@3.1.3

## 5.4.0

### Minor Changes

- 1270d49: Postgres follows the shared Package rules: `PostgresMigrateOptions` and `PostgresTransactionRunOptions` are exported; `postgresPoolCreate`'s `connectTimeoutMs`, `max` and `vendor` and `postgresMigrate`'s `vendor` also take `null` for their default (`queryTimeoutMs: null` still turns the limit off, as its doc says); `postgresPoolCreate` refuses a `max` or `connectTimeoutMs` that is not a positive integer (`connectTimeoutMs: 0`, which pg read as no limit, now throws); and each bad-option `TypeError` message starts with the function's name (`postgresPoolCreate: max must be a positive integer`, `postgresKeysetCreate: after.value: …`), and a `databaseUrl` that does not parse throws `<function>: databaseUrl is not a valid URL` without echoing it. The option checks moved to tests that run without Docker (`pnpm test:unit`).

### Patch Changes

- 84c85e1: README and doc comment wording: examples show their imports, Exports rows name each export, and glossary words read as the glossary writes them.
- e7bc75a: Comments above the URL checks name their copy in the queue Package.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- Updated dependencies [d580a34]
- Updated dependencies [84c85e1]
- Updated dependencies [e7bc75a]
- Updated dependencies [e7bc75a]
- Updated dependencies [e7bc75a]
- Updated dependencies [bfb7735]
- Updated dependencies [9a5b1a1]
- Updated dependencies [d580a34]
  - @n8io/baseline-id@3.0.2
  - @n8io/baseline-logger@3.1.2
  - @n8io/baseline-result@1.1.4

## 5.3.1

### Patch Changes

- e1fafaf: Rewrite the README: a promise, an animated diagram, a Guarantees table, a short example and the reference folded below.
- Updated dependencies [e1fafaf]
- Updated dependencies [df8b85a]
- Updated dependencies [e1fafaf]
  - @n8io/baseline-id@3.0.1
  - @n8io/baseline-logger@3.1.1
  - @n8io/baseline-result@1.1.2

## 5.3.0

### Minor Changes

- 96f9429: Refuse a cursor an integer column cannot hold. `CursorKind` gains `integer`: `cursorDecode` reads a cursor whose value is not a whole number from -2147483648 to 2147483647 as none, so the list shows its first page instead of a 500. `postgresKeysetCreate` takes `kind: "integer"` (an `integer` or `serial` column only) and throws a `TypeError` for a number its `integer` or `smallint` sort column cannot hold, whatever the kind. The Foo contract test pages every sort, with ties, through the new `cursorTestPagesCheck` helper.

## 5.2.0

### Minor Changes

- 78bef1a: Add the helpers a Domain with more than CRUD kept writing by hand:
  - `postgresKeysetCreate({ after?, descending, idColumn, kind, sortColumn })` builds keyset paging's `where` and `orderBy` for a `text` (byte order), `number` or `date` sort, with the id as tie-breaker. A cursor value of the wrong type for `kind`, or a date that is not an ISO instant, throws a `TypeError`.
  - `postgresAdvisoryLockTake(db, key)` takes a transaction-scoped advisory lock on a string key.
  - `postgresUniqueViolationRead(error)` returns the violated constraint with its columns and values; `postgresUniqueViolationIs` stays.
  - A new `@n8io/baseline-postgres/testing` entry exports `postgresTestInterleave({ first, second, pgPool, timeoutMs? })`, which forces the interleaving a race test needs and reports whether the second transaction waited on a lock.

## 5.1.0

### Minor Changes

- 11a204e: Postgres holds up with many processes on one database.
  - `postgresPoolCreate` takes `queryTimeoutMs` (default 15 s, `null` for no limit): a query that runs longer rejects and its connection is closed. The server may still finish it. Idle connections are probed after 10 s. A Project with a query that needs longer than 15 s outside `postgresMigrate` sets `queryTimeoutMs` in `src/connections.ts`.
  - `postgresMigrate` waits at most `lockWaitMs` (default 60 s) for its lock and then fails with an error that names the lock. It refuses to run through a connection pooler such as PgBouncer, where the lock would outlive the run and block the next one.
  - Template: `DATABASE_POOL_MAX` sets the most Postgres connections one process opens; without it the Server opens up to 10 and the Worker up to 5 (it was 10). `DATABASE_MIGRATE_URL` points migrate at Postgres itself where `DATABASE_URL` goes through a pooler.

## 5.0.0

### Major Changes

- bcdb0ce: A function with three or more inputs takes one typed input object, and Biome's `useMaxParams` (max 2) now fails on a third parameter in the packages and the Template. A callback whose shape a library fixes (pino's `logMethod`, the Pulsar client's log, `String.replace`, the `DrizzleQueryError` constructor in a logger test) carries a `biome-ignore` naming that library.

  Breaking changes in the packages, with the new call:
  - `@n8io/baseline-cache`: `CacheStore.set({ json, key, ttlMs })`. A Project's own `CacheStore` changes its `set` the same way. `Cache<T>.set(id, value)` is unchanged.
  - `@n8io/baseline-live/client`: `useLiveUpdates({ channel, id, pathPrefix? })`.
  - `@n8io/baseline-postgres`: `postgresTransactionRun({ pgPool, timeoutMs?, work })`, where a `null` or missing `timeoutMs` means 5 s.
  - `@n8io/baseline-queue`: `queueConsumerCreate({ eventName, queueName, run, schema })`, `queueScheduleCreate({ cron, name, run })`, `queueSchedulesRegister({ env, queue, schedules })` and `queueJobRun({ job, queueName, work })`.

  `@n8io/baseline-authn` and `@n8io/baseline-pulsar` change only inside.

  In the Template, `useLiveUpdates`, `queueScheduleCreate`, `queueSchedulesRegister` and the test helpers move to the object form. A Use case that a Consumer calls takes the `inbox` in its input, `u.invoiceCreate(actor, { amountCents, customerId, inbox })`, so a Use case keeps two parameters. To upgrade a Project: change each call above, including every Domain's `api/<domain>-schedule.ts` (`queueScheduleCreate`), `src/worker.ts` (`queueSchedulesRegister`), each `ui/routes/<domain>-detail.tsx` (`useLiveUpdates`), each `spi/<domain>-transaction.postgres.ts` (`postgresTransactionRun`) and each Consumer and the Use case it calls. Each Domain's tests copied from foo change too: `spi/<domain>-transaction.postgres.test.ts` (`queueConsumerCreate`), `test/integration/<domain>-worker-shutdown.test.ts` (`productionServerWaitFor`), and the local helpers in `api/<domain>-routes.test.ts`, `ui/routes/<domain>-detail.test.ts` and `use-cases/<domain>-stale-archive.test.ts`; then run `pnpm check`, which names any function left with three parameters.

## 4.0.0

### Major Changes

- a61f217: Every handle that must be closed now has `[Symbol.asyncDispose]`, which calls its named close, so `await using` closes it however its block ends: `LiveHub` (`close`), `Queue` (`stop`), `HealthServer` (`close`), `Analytics` (`close`), `Pulsar` (`close`) and `PostgresPool` (`end`; the type is now pg's pool plus `AsyncDisposable`, and `postgresPoolCreate` adds the method to the pool it returns). The named methods stay.

  Breaking for code that builds one of these handles by hand, such as a test fake typed `LiveHub` or `Analytics`, or a raw `pg.Pool` passed where a `PostgresPool` is expected: add `[Symbol.asyncDispose]`, or build the pool with `postgresPoolCreate`.

  In the Template, `docs/agents/using.md` states the rule: use `using` for a resource that lives for one block (a test, a script step, a short helper); the shutdown package owns everything that lives as long as the process.

### Patch Changes

- Updated dependencies [3348934]
- Updated dependencies [94f2893]
  - @n8io/baseline-logger@3.1.0
  - @n8io/baseline-id@3.0.0

## 3.0.0

### Major Changes

- 1137ee3: Three more Package surfaces stop naming a vendor.

  `@n8io/baseline-live`: `liveStreamCreate({ liveHub, channel, id, expiresAt, signal })` no longer takes a Hono context. It answers a web `Response` for any server, and the `hono` peer is gone. Pass the request's `signal` (`c.req.raw.signal` in Hono) so the stream ends when the request is aborted. A page that stops reading is dropped once 64 KiB wait for it. The response no longer sends `Connection: keep-alive`, which HTTP/2 forbids.

  `@n8io/baseline-postgres`: `postgresPoolCreate` takes `{ databaseUrl, max?, connectTimeoutMs? }`, not pg's `PoolConfig`. The Package exports `PostgresPool` and `PostgresClient`; name those in your own signatures. They are still pg's pool and client, because Drizzle needs the real ones. Other `PoolConfig` overrides (`ssl`, `idleTimeoutMillis` and the rest) are no longer accepted; put them in the database URL where pg reads them, or ask for an option.

  `@n8io/baseline-telemetry`: the new `@n8io/baseline-telemetry/span` entry exports `telemetrySpanAttributesSet(attributes)` and `telemetrySpanRun(name, work)`.

  In the Template, no file in `src/` imports `@opentelemetry/api` or `pg`: Use cases set span attributes with `telemetrySpanAttributesSet`, and architecture rules A8 and A21 enforce it. Architecture rule A16 now reads `telemetrySpanAttributesSet` and also allows a `baseline.<domain>.<thing>_count` key. When you upgrade: remove the first argument of each `liveStreamCreate` call, pass `signal` and answer with `c.newResponse(live.body, live)` as Foo's `api/foo-live.ts` does (a bare `Response` loses headers that middleware set with `c.header()`), replace `trace.getActiveSpan()?.setAttributes(...)` with `telemetrySpanAttributesSet(...)` and a hand-written child span with `telemetrySpanRun`, replace `pg.Pool` with `PostgresPool`, and rename a `connectionTimeoutMillis` override to `connectTimeoutMs`.

### Minor Changes

- 867f91e: Vendor-only settings have one way in. `postgresPoolCreate`, `postgresMigrate`, `queueCreate`, `queueMigrate`, `pulsarCreate` and `analyticsMixpanelCreate` take a `vendor` option, typed as the vendor's own settings and passed through: `ssl` for Postgres, pg-boss's tuning, OAuth2 or mTLS for Pulsar, Mixpanel's `host` for data residency. A Package's named options win, and `vendor` throws on the keys they set and on the ones that would do nothing. `vendor` is outside each Package's contract: it is not tested, and a vendor swap deletes it.

  In the Template, `docs/agents/vendor-settings.md` says when to use it, and architecture rule A12 allows the vendor factories only in `src/connections.ts`, `src/redis.ts` and the `src/*-open.ts` files.

  A factory that is one vendor's takes one options object: `analyticsMixpanelCreate({ token, vendor? })`, `cacheStoreRedisCreate({ redisClient })` and `liveHubRedisCreate({ redisClient })` replace their positional forms. When you upgrade, wrap the argument of those three calls.

### Patch Changes

- Updated dependencies [d63058e]
  - @n8io/baseline-logger@3.0.0

## 2.0.0

### Major Changes

- 1cc11af: Exports follow the full naming rule: factories end in `Create`, predicates end in `Is`, `Has` or `Can`, and every export starts with its package's name. No old names remain as aliases. Rename these imports:
  - authn: `authnRoutes` → `authnRoutesCreate`, `authnMiddleware` → `authnMiddlewareCreate`.
  - http: `httpErrorResponses` → `httpErrorResponsesCreate`, `httpErrorBody` → `httpErrorBodyCreate`, `httpProblemSchema` → `httpProblemSchemaCreate`.
  - id: `idSchema` → `idSchemaCreate`.
  - postgres: `postgresIdColumn` → `postgresIdColumnCreate`, `postgresTransaction` → `postgresTransactionRun`, `postgresUniqueViolation` → `postgresUniqueViolationIs`.
  - queue: `consumerCreate` → `queueConsumerCreate`, `consumersStart` → `queueConsumersStart`, `consumersSubscribe` → `queueConsumersSubscribe`, `scheduleCreate` → `queueScheduleCreate`, `schedulesRegister` → `queueSchedulesRegister`.
  - shutdown: `shutdownHandle` → `shutdownHandleCreate`.
- 17d5d09: `postgresPortsGuard`, `postgresCursorEncode`, `postgresCursorDecode` and `PostgresCursor` move out of `@n8io/baseline-postgres` into the Template, because the memory adapters use them too and none of them touches Postgres. They are now `transactionPortsGuard` in `src/transaction-ports-guard.ts` and `cursorEncode`, `cursorDecode` and `Cursor` in `src/cursor.ts`. When you upgrade, copy both files from the Template. In each Domain's `spi/*-transaction.memory.ts` and `spi/*-transaction.postgres.ts`, import `transactionPortsGuard` from `../../../transaction-ports-guard.ts`; in `spi/*-repository.memory.ts` and `spi/*-repository.postgres.ts`, import `cursorEncode` and `cursorDecode` from `../../../cursor.ts`.

### Patch Changes

- Updated dependencies [5985c99]
- Updated dependencies [1cc11af]
  - @n8io/baseline-result@1.1.1
  - @n8io/baseline-id@2.0.0

## 1.2.0

### Minor Changes

- daecd9a: The @n8io/baseline-* packages publish publicly to npmjs, so installs need no npm token. Projects drop the `@n8io:registry` line from `.npmrc`, and the image builds with no `packages_token` secret.

### Patch Changes

- 6e5f6e7: baseline is open source under the MIT license, and every package declares `"license": "MIT"`. The template is fetched over plain HTTPS, so `domain-create` and `template-upgrade` no longer need a `gh` login; `app-create` needs one only to create the project repo.
- 793ad13: Each package ships a README on npmjs: what it does, how to install it, its exports, an example, and the env vars and peers it needs.
- Updated dependencies [daecd9a]
- Updated dependencies [6e5f6e7]
- Updated dependencies [793ad13]
  - @n8io/baseline-id@1.1.0
  - @n8io/baseline-logger@2.1.0
  - @n8io/baseline-result@1.1.0

## 1.1.0

### Minor Changes

- f6ad1f1: Add `postgresPortsGuard` and `postgresCursorEncode`/`postgresCursorDecode` (generic over the id prefix). The Foo SPI imports them instead of keeping its own `foo-ports-guard.ts` and `foo-cursor.ts`, so a new Domain no longer copies them.

### Patch Changes

- b99f091: Trim exports nobody imports and the dependencies nobody uses.
  - logger: the root no longer exports `LoggerErr`, `loggerErrSerialize`, `loggerRedactPaths` or `LoggerFields`. Import `loggerErrSerialize` from `@n8io/baseline-logger/err-serialize`.
  - authn: the root no longer exports `AuthnInvalidError`.
  - live: the root no longer exports the `LiveUpdate` type. `liveRedis` now takes the `RedisClient` type and time limit from `@n8io/baseline-cache`.
  - cache: `cacheRedisClientCreate` takes only `{ cacheUrl }`, and the root exports `cacheTimeLimit`.
  - postgres: drops its unused `zod` peer dependency.
  - app: drops the unused `lucide-react` dependency.
- Updated dependencies [b99f091]
  - @n8io/baseline-logger@2.0.0

## 1.0.0

### Major Changes

- 81a9ef4: First release of the twelve shared packages.

### Patch Changes

- Updated dependencies [81a9ef4]
  - @n8io/baseline-id@1.0.0
  - @n8io/baseline-logger@1.0.0
  - @n8io/baseline-result@1.0.0
