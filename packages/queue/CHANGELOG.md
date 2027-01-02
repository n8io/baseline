# @n8io/baseline-queue

## 12.1.2

### Patch Changes

- d4088c0: A worker whose claim on a job had lapsed can no longer complete or fail the newer attempt of that job.

## 12.1.1

### Patch Changes

- ac61c05: An Error report says what failed instead of only "Error" (#1413). Its title is the class name and the message the error was logged with, which is fixed text, then the error's `code`; each cause shows its own code. The error's own message still never leaves the process. A Project gets the log message by handing it on, as `app@32.0.0:apps/app/src/error-tracking-open.ts` does in `loggerErrorListen`.

  `log-message-literal` is stricter: a log's message must be a string written in the call, or a choice between such strings. `error.message`, a template literal, a function's result or, beside fields, a variable is refused; put the value in the fields.

  The queue's warnings from pg-boss are now logged as "Queue warning; the queue keeps working", with pg-boss's own text in `queueWarning.message`. An alert that matched that text must match the field.
- Updated dependencies [ac61c05]
  - @n8io/baseline-logger@6.2.0

## 12.1.0

### Minor Changes

- cc61b2f: A short Postgres blip no longer reaches error tracking (#1409). The queue logs a lost connection as a warning, at most once per 30 s per queue, and one error once Postgres has been unreachable for over 2 minutes. What was an error for any other reason still is, at once. An alert on "Queue error" for a Postgres outage must match "Postgres has been unreachable for over 2 minutes" instead.

## 12.0.0

### Major Changes

- a6b85ba: `EventsPublisher` no longer has `committed()`, which did nothing on the queue and on its memory twin: a publish writes on the transaction's client, so there is nothing to send after COMMIT. Delete every call to it.

### Minor Changes

- c7a9029: `queueCreate` takes a `now` option, the clock it reads, default `Date.now`. pg-boss is pinned to 12.42.1: a publish rewrites pg-boss's insert, and now throws instead of running a second statement if that text ever differs.

### Patch Changes

- 33c9a04: Corrected the JSDoc on the Consumer and Schedule `run` options: an err Result completes the job like ok and is not retried; a throw is retried, and the last failed attempt on an Event handler holds its key back.
- Updated dependencies [8aa967e]
- Updated dependencies [6ddc72b]
- Updated dependencies [c7a9029]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0
  - @n8io/baseline-logger@6.1.0

## 11.2.0

### Minor Changes

- 54f822c: Postgres now tells a Worker about each new job, so it starts at once instead of at the next 2 s poll, and an idle Worker polls every 30 s instead of every 2 s. A Worker holds one more Postgres connection, beside `DATABASE_POOL_MAX`: count it against `max_connections`. Behind PgBouncer in transaction mode nothing changes: the Worker logs one warning at boot and polls every 2 s. `@n8io/baseline-postgres` pools have a new `listen(channel, handlers)` (#1217).

## 11.1.1

### Patch Changes

- 0ed4049: `queueCreate` before `queueMigrate` has run, or after an upgrade it has not run for, now logs an error saying to run `queueMigrate` (`pnpm migrate`) before the Server and Worker start, and rejects with `code` "QUEUE_MIGRATE_NEEDED". The logger keeps `code` but never a message, so a first deploy that skipped migrate showed only a bare "a connection did not open".

## 11.1.0

### Minor Changes

- cf998c0: Log one info line when the Postgres pool is created, the Redis client connects and the Queue starts, so a boot shows what each Package opened (no URLs).

### Patch Changes

- cf998c0: Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.

## 11.0.6

### Patch Changes

- 8b67c38: Log a failure that was swallowed (queue settle, worker stop and blocked-key check, live late subscribe, postgres pool end, LaunchDarkly provider close) through the Package's logger; every remaining ignored failure goes through `sharedPromiseIgnoreFailure`, which says why it is safe.
- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0
  - @n8io/baseline-logger@6.0.0

## 11.0.5

### Patch Changes

- 1c4bfa2: Internal cleanup: fewer type casts and simpler functions, with no change in behavior.
- 13810cc: Internal cleanup with no behavior change: fewer type casts in the Event publisher and `sdkFetch`, and the blocked-key check split into smaller functions.
- Updated dependencies [93e7ad4]
- Updated dependencies [b43cf6e]
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-logger@5.0.1
  - @n8io/baseline-shared@1.1.2

## 11.0.4

### Patch Changes

- aebe4a0: Updates dependencies to their latest minor and patch releases.

## 11.0.3

### Patch Changes

- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
  - @n8io/baseline-logger@5.0.0

## 11.0.2

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0

## 11.0.1

### Patch Changes

- 97b8b02: The Worker's daily Inbox prune deletes in batches of 10,000 rows, and `queueMigrate` indexes `queue.inbox(created_at)` without locking writes.
- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0

## 11.0.0

### Major Changes

- 6dca90d: The queue's metrics follow the OpenTelemetry naming rules: one entity per name, singular, `.count` for how many there are, and the unit in the `unit` option, not the name. A Worker emits the new names and not the old ones, so change every dashboard and alert that reads them (the instrumentation scope is still `@n8io/baseline-queue`):

  | Old name                              | New name                                         | Unit           |
  | ------------------------------------- | ------------------------------------------------ | -------------- |
  | `baseline.queue.blocked_keys`         | `baseline.queue.blocked_key.count`               | `{key}`        |
  | `baseline.queue.blocked_key_age`      | `baseline.queue.blocked_key.age`                 | `s`            |
  | `baseline.queue.blocked_key_waiting`  | `baseline.queue.blocked_key.waiting_event.count` | `{event}`      |
  | `baseline.queue.blocked_keys_expired` | `baseline.queue.blocked_key.expirations`         | `{expiration}` |

  `baseline.queue.dead_letters` keeps its name and unit (`{job}`): a counter of countable things is plural under the same rules.

### Patch Changes

- 18c2f4c: `queueCreate`, `queueMigrate` and `queueSchedulesSync` stop pg-boss with one shared constant instead of three copies of the same literal. Behaviour is unchanged.
- Updated dependencies [18c2f4c]
- Updated dependencies [18c2f4c]
- Updated dependencies [6dca90d]
  - @n8io/baseline-shared@0.1.3
  - @n8io/baseline-logger@4.2.0

## 10.0.0

### Major Changes

- 3d252a0: `QueueVendorOptions`, `QueueMigrateVendorOptions` and `QueueSchedulesSyncVendorOptions` are no longer exported, so no public type names a pg-boss type. The `vendor` option of `queueCreate`, `queueMigrate` and `queueSchedulesSync` takes the same keys as before: write the object inline in the Project's wiring file (`src/queue-open.ts`, `src/migrate.ts`), or take `NonNullable<QueueOptions["vendor"]>` and its like. The vendor-public-types test now covers this Package.

### Patch Changes

- 8a03afb: The `vendor` key check in `queueMigrate` and `queueSchedulesSync` now calls `sharedVendorKeyRefused` from `@n8io/baseline-shared`. Behaviour is unchanged: the same `TypeError` for a `vendor` key other than `application_name`, `options` and `ssl`.
- 126f764: The package's logger is now built on its first use, not when the module loads, so a bad `LOG_LEVEL` no longer throws at import. The same `TypeError` is thrown by the first call that needs the logger.
- 6b596a6: The package's default logger now comes from `@n8io/baseline-logger`'s `loggerDefaultCreate`. Behaviour is unchanged: the logger is built on its first use, and a bad `LOG_LEVEL` throws the same `TypeError` there.
- 39c8e87: `queueOrderedBlockedKeysWatch` takes an optional `clock` in its timing argument: the time, in ms since the epoch, that its checks compare each blocked Event's deletion time and last report against. It defaults to the database's `now()`, so behaviour is unchanged unless a caller passes one; tests use it to move time on without waiting.
- 6dedf6c: `queueMigrate` now gives up on pg-boss's index builds after 10 minutes by default (`indexesDeadlineMs` defaults to 600000) instead of waiting with no deadline. Pass a larger `indexesDeadlineMs` to wait longer; there is no unlimited value.
- Updated dependencies [8a03afb]
- Updated dependencies [b3a3a95]
- Updated dependencies [6b596a6]
- Updated dependencies [39c8e87]
  - @n8io/baseline-shared@0.1.2
  - @n8io/baseline-logger@4.1.0

## 9.1.2

### Patch Changes

- 0202e13: `sharedTimeRace` and `sharedTimeLimit` now wait the full duration for a delay over 2147483647 ms (they fired after about 1 ms), and `sharedTimeTimer` is new. Shutdown clears its default timers when a run ends. `queueMigrate` still waits as long as pg-boss's index builds take; a new optional `indexesDeadlineMs` makes it throw after that many ms, and sets no limit by default. `analyticsLoggerCreate` takes a `logger` option.
- Updated dependencies [0202e13]
- Updated dependencies [f89d502]
  - @n8io/baseline-shared@0.1.1
  - @n8io/baseline-logger@4.0.0

## 9.1.1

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

## 9.1.0

### Minor Changes

- d5953b6: New export `QueueBlockedKey` (`{ consumer, key }`), the type `blockedKeyRetry` and `blockedKeyGiveUp` take and `blockedKeys()` lists. queueCreate refuses an unknown `role` with a `TypeError` (`queueCreate: role must be "publisher" or "worker", found "x"`), where it used to open a publisher. README: one Exports shape, the memory publisher serves `memory://` in development too, and each options field has a doc comment.
- 3e45f69: Exported types and functions take and return readonly arrays (consumers, schedules, queuesRemoved, blockedKeys, values), so a caller's array is never edited and an array a Package returns cannot be. A mutable array a caller passes in still compiles; code that edits a returned array, or hands it to a function that wants `T[]`, copies it first.

### Patch Changes

- Updated dependencies [d5953b6]
- Updated dependencies [f0993b4]
  - @n8io/baseline-logger@3.1.3

## 9.0.0

### Major Changes

- 1270d49: The queue follows the shared Package rules. Breaking: `Queue.stop()` is `close()`, the name every Package's own handle closes with; `queueEventsMemoryCreate` is `queueEventsPublisherMemoryCreate`, named for the port it fills, and a contract test in this repository now runs the same cases against it and the queue's own publisher; `queueMigrate` and `queueSchedulesSync` throw on a `vendor` key other than `ssl`, `application_name` and `options`, and on `vendor.ssl` beside an `ssl…` parameter in `databaseUrl`, as `postgresMigrate` does (typed code that set TLS in both places now throws); and the path for releases before 8 is gone (a worker no longer drains an unordered `<queueName>` queue and `queueMigrate` no longer deletes one), so a Project on 7 or earlier upgrades to 8 first and lets its migrate remove the old queues (README "Upgrading to 9" says how to check). A bad option's `TypeError` message starts with the function's name, `queueSchedulesSync`'s bad cron included (`queueSchedulesSync: schedules: invalid cron for …`). Each options object has an exported type (`QueueOptions`, `QueueMigrateOptions`, `QueueSchedulesSyncOptions`, `QueueSchedulesStartOptions`, `QueueScheduleOptions`, `QueueConsumerOptions`, `QueueEventsPublisherMemoryOptions`), and an optional field also takes `null` for its default. README "Upgrading to 9" lists each step.

### Minor Changes

- e7bc75a: Export `QueueSchedulesSyncVendorOptions` (the keys `queueMigrate` takes). A Queue from elsewhere now throws `<function>: queue must come from queueCreate`, and an Event published without a key `publish: key must not be empty (Event <name>)`.

### Patch Changes

- 84c85e1: README and doc comment wording: examples show their imports, Exports rows name each export, and glossary words read as the glossary writes them.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- Updated dependencies [e7bc75a]
- Updated dependencies [e7bc75a]
- Updated dependencies [bfb7735]
- Updated dependencies [9a5b1a1]
- Updated dependencies [d580a34]
  - @n8io/baseline-logger@3.1.2
  - @n8io/baseline-result@1.1.4

## 8.2.0

### Minor Changes

- 432ec1c: A blocked Event key is now hard to miss. The once-a-minute watch in every Worker logs a blocked key at error level with an `err` (`QueueBlockedKeyError`, whose message names the Consumer but never a key), so it reaches error tracking, and logs it again every 24 hours while it stays blocked. From 24 hours before the queue deletes the failed Event it warns with that time, and when the queue has deleted it unreleased it logs at error (`QueueBlockedKeyExpiredError`) and adds to the counter `baseline.queue.blocked_keys_expired`. Two new gauges per Consumer: `baseline.queue.blocked_key_age` (seconds since the oldest blocked key failed) and `baseline.queue.blocked_key_waiting` (Events waiting behind blocked keys). `blockedKeys()` also returns `deleteAt`, when the queue deletes the failed Event unless it is released first.
- 9d22059: `queue.blockedKeyRetry({ consumer, key })` and `queue.blockedKeyGiveUp({ consumer, key })` release a blocked Event key without SQL: the first runs the failed Event again before the Events waiting behind it, the second gives it up so the key moves on (its copy in `<queueName>.dead` stays). Both resolve `false` when that Consumer has no blocked Event for that key, and both work on a `"publisher"` Queue. The README runbook leads with them; the SQL stays as a fallback for when only psql is at hand.

### Patch Changes

- 2fb6d06: The README's blocked-key runbook has a diagram again: an Event that fails all five attempts goes to `.dead`, its key is held while other keys carry on, and once it is given up the key moves on.
- 68bd0d6: The README's order diagram now shows a retry that succeeds: a failed Event holds its key's later Events until its retry, then every Event is handled in order.

## 8.1.1

### Patch Changes

- ede01ee: Rewrite the README: a Guarantees table, a short example, animated diagrams of per-key order and the outbox, and the reference folded below.
- Updated dependencies [df8b85a]
- Updated dependencies [e1fafaf]
  - @n8io/baseline-logger@3.1.1
  - @n8io/baseline-result@1.1.2

## 8.1.0

### Minor Changes

- a278133: Four small gaps, found building the showcase app.
  - cache: `cacheCreate(store, { keyOf, prefix, schema })` returns a cache whose `set(value)` takes the value alone, so a Domain no longer needs a wrapper to turn `set(id, value)` into `set(value)`.
  - queue: `@n8io/baseline-queue/testing` exports `queueTestConsumerRun({ consumer, data, eventId? })`, which runs one Event through a Consumer as the worker does. `queueCreate` on a database that was never migrated now says "the queue schema is missing in this database: run queueMigrate (pnpm migrate)", with pg-boss's error as `cause`.
  - live: `useLiveUpdates({ channel, id: string | null })`; a `null` id opens no stream.
  - telemetry (breaking): a signal with no `OTEL_<SIGNAL>_EXPORTER` and no OTLP endpoint (`OTEL_EXPORTER_OTLP_ENDPOINT` or the signal's own) now exports nothing. Before, it exported to `localhost:4318`, and every script waited about 9 s at exit for a collector that was not there.

  To upgrade a Project: if you relied on the default `localhost:4318` with no endpoint variable, set `OTEL_EXPORTER_OTLP_ENDPOINT` where you run a collector. The Template's `.env.development` already does.

## 8.0.0

### Major Changes

- d96b15b: Events are kept in order per Event key, and Consumers fetch them in batches.
  - **Breaking:** `EventsPublisher.publish` takes one object with a required, non-empty `key`: `publish({ name, data, key })`. The key is the Event key, the id of the entity the Event is about. `queueEventsMemoryCreate` records the key too. In a Project, every `publish(name, data)` becomes `publish({ name, data, key })`, and the Domain's `<domain>Events` port and memory state gain `key`.
  - Each Consumer gets the Events of one Event key one at a time, in the order their transactions committed, on any number of workers; other keys run beside them. A worker fetches up to 10 Events at once and runs 4 at a time, and a backlog drains without waiting for a poll (measured: about 1,000 Events a second over 50 keys on 12 workers, about 150 a second on one busy key).
  - An Event that fails all five attempts now stays in its queue for 7 days and holds back its Event key, with a copy in `<queueName>.dead`. `queue.blockedKeys()` lists blocked keys, the worker logs each at error level, and the queue README has the runbook to run the Event again or give it up.
  - A worker that dies mid-Event or mid-Schedule is noticed within 30 to 90 s (it was 15 minutes), and a fetch still running after five minutes has its unfinished Events failed and retried.
  - Upgrading needs no step: Consumer queues move to `<queueName>.ordered`, the old queues are drained during the rollout and removed by a `queueMigrate` a week or more later. See "Upgrading to 8" in the queue README.
  - `events-and-bridges.md` gains the Event key, the ordering guarantee and the rule for changing an Event's shape across a rollout. "Event key" is a glossary term.
- 0029cba: Baseline no longer supports Apache Pulsar. `@n8io/baseline-pulsar` is removed from the repo and gets no further releases; Events run on the queue alone.
  - **Breaking:** queue no longer exports `queueJobRun` or `queueRetryLimit`, which only the pulsar package used.
  - app: `eventsOpen(queue)` in `src/events-open.ts` takes the queue alone, and only the composition roots, `src/authn.ts` and `src/connections.ts` read `#env` (rule A22). The docs drop their Pulsar notes. To upgrade, change `src/events-open.ts` and its call in `src/queue-open.ts` to match, and copy `architecture-test-rules.ts` with `architecture-test-samples/a22-ui-reads-env.txt` together (the A22 message changed). A Project still on Pulsar stays on its pulsar 4.x and this Template's previous release: pulsar 4 works with queue 7 only.
- c12b043: Workers stay up through a Postgres failover, and Schedules are safe in a rolling deploy.
  - **Liveness.** `queue.isAlive()` is false only when the worker's own poll loop hangs. A poll that fails counts as proof the loop runs, so a Postgres outage of any length no longer makes every Worker fail `/livez` and restart together; they carry on by themselves when Postgres is back. A process that cannot reach Postgres at boot still fails and never reports ready.
  - **Breaking:** `queueSchedulesRegister` is replaced by two functions. `queueSchedulesSync({ databaseUrl, schedules, env })` adds, updates and removes Schedules from the migrate entry, once per deploy with the newest code. `queueSchedulesStart({ queue, schedules, env })` runs them in the worker and changes nothing: a Worker of the previous version that boots mid-rollout can no longer remove a new Schedule or put an old cron back. A Schedule the database does not hold is not started and is logged as a warning.
  - `queueCreate` takes `concurrency`: how many Events and Schedule runs a worker has under way at once, across all its Consumers and Schedules (default 4). It was 4 per Consumer, which let a Worker with a few Consumers use up its own pool. An Event or run that the queue has given up, because it hangs, gives its place back.
  - Every worker looks for blocked Event keys once a minute, logs each new one at error level and reports `baseline.queue.blocked_keys` per Consumer, so a key blocked by an Event the queue failed by itself is seen too.
  - Queue errors that pg-boss reports as plain objects are logged as an `Error` with the message, stack and code, and the object as its `cause`, and each queue's failures are logged once per 30 s, so an outage does not log every failed poll. A worker whose queue `queueMigrate` has removed logs one warning and stops polling it, where it used to log an error on every poll.
  - Template: `src/migrate.ts` syncs the Schedules, `src/worker.ts` starts them, and each Domain's `api/<domain>-schedule.ts` exports its name and cron as `<domain>Schedule` beside `<domain>ScheduleCreate`. `src/connections.ts` runs one query at boot, so a Server or Worker that cannot reach Postgres never reports ready. The Worker no longer waits 5 s before it shuts down, since no load balancer sends it traffic, and it runs one Event or Schedule run fewer at once than its pool has connections.

  To upgrade a Project: in each `api/<domain>-schedule.ts` export `<domain>Schedule = { cron, name }` and spread it into `queueScheduleCreate`; export it from `api/index.ts`; in `src/migrate.ts` call `queueSchedulesSync({ databaseUrl, env: ENV, schedules: [...] })` after `queueMigrate`; in `src/worker.ts` rename `queueSchedulesRegister` to `queueSchedulesStart` and set `drainDelayMs: 0`; copy the query in `connectionsOpen` and the `concurrency` line in `src/queue-open.ts`. Run migrate before the new Workers start, as every deploy does, and give migrate the same `SCHEDULE_*` variables as the Worker: the cron overrides now act in migrate, and the Worker reads only `off`.

## 7.0.0

### Major Changes

- bcdb0ce: A function with three or more inputs takes one typed input object, and Biome's `useMaxParams` (max 2) now fails on a third parameter in the packages and the Template. A callback whose shape a library fixes (pino's `logMethod`, the Pulsar client's log, `String.replace`, the `DrizzleQueryError` constructor in a logger test) carries a `biome-ignore` naming that library.

  Breaking changes in the packages, with the new call:
  - `@n8io/baseline-cache`: `CacheStore.set({ json, key, ttlMs })`. A Project's own `CacheStore` changes its `set` the same way. `Cache<T>.set(id, value)` is unchanged.
  - `@n8io/baseline-live/client`: `useLiveUpdates({ channel, id, pathPrefix? })`.
  - `@n8io/baseline-postgres`: `postgresTransactionRun({ pgPool, timeoutMs?, work })`, where a `null` or missing `timeoutMs` means 5 s.
  - `@n8io/baseline-queue`: `queueConsumerCreate({ eventName, queueName, run, schema })`, `queueScheduleCreate({ cron, name, run })`, `queueSchedulesRegister({ env, queue, schedules })` and `queueJobRun({ job, queueName, work })`.

  `@n8io/baseline-authn` and `@n8io/baseline-pulsar` change only inside.

  In the Template, `useLiveUpdates`, `queueScheduleCreate`, `queueSchedulesRegister` and the test helpers move to the object form. A Use case that a Consumer calls takes the `inbox` in its input, `u.invoiceCreate(actor, { amountCents, customerId, inbox })`, so a Use case keeps two parameters. To upgrade a Project: change each call above, including every Domain's `api/<domain>-schedule.ts` (`queueScheduleCreate`), `src/worker.ts` (`queueSchedulesRegister`), each `ui/routes/<domain>-detail.tsx` (`useLiveUpdates`), each `spi/<domain>-transaction.postgres.ts` (`postgresTransactionRun`) and each Consumer and the Use case it calls. Each Domain's tests copied from foo change too: `spi/<domain>-transaction.postgres.test.ts` (`queueConsumerCreate`), `test/integration/<domain>-worker-shutdown.test.ts` (`productionServerWaitFor`), and the local helpers in `api/<domain>-routes.test.ts`, `ui/routes/<domain>-detail.test.ts` and `use-cases/<domain>-stale-archive.test.ts`; then run `pnpm check`, which names any function left with three parameters.

## 6.0.0

### Major Changes

- a61f217: Every handle that must be closed now has `[Symbol.asyncDispose]`, which calls its named close, so `await using` closes it however its block ends: `LiveHub` (`close`), `Queue` (`stop`), `HealthServer` (`close`), `Analytics` (`close`), `Pulsar` (`close`) and `PostgresPool` (`end`; the type is now pg's pool plus `AsyncDisposable`, and `postgresPoolCreate` adds the method to the pool it returns). The named methods stay.

  Breaking for code that builds one of these handles by hand, such as a test fake typed `LiveHub` or `Analytics`, or a raw `pg.Pool` passed where a `PostgresPool` is expected: add `[Symbol.asyncDispose]`, or build the pool with `postgresPoolCreate`.

  In the Template, `docs/agents/using.md` states the rule: use `using` for a resource that lives for one block (a test, a script step, a short helper); the shutdown package owns everything that lives as long as the process.
- 719041e: `queueEventsMemoryCreate` takes one options object: `queueEventsMemoryCreate({ published })`. `published` is optional and so is the whole argument, so `queueEventsMemoryCreate()` still works. A call that passes the array on its own no longer compiles.

  In the Template, `foo-transaction.memory.ts` passes `{ published: pending }`. When you upgrade, make the same change in every Domain's `spi/<domain>-transaction.memory.ts`: `queueEventsMemoryCreate<…>(pending)` becomes `queueEventsMemoryCreate<…>({ published: pending })`.

### Minor Changes

- 94f2893: Four Packages no longer need you to install Zod to use them. You bring the schema library, and each README shows how to pass a Zod schema.
  - `@n8io/baseline-cache` and `@n8io/baseline-queue`: `cacheCreate`'s `schema` and `queueConsumerCreate`'s schema are any [Standard Schema](https://standardschema.dev), so a Zod, Valibot or ArkType schema goes in as it is. Calls that pass a Zod schema do not change. The `zod` peer is gone. A Consumer's validation error now names the paths that failed in its message (`Event failed validation for billing.order-placed at totalCents`) and has no `cause`, so no validator's message can put an Event's values in a log.
  - `@n8io/baseline-id`: `idSchemaCreate` is gone. `idPatternCreate(prefix)` returns the `RegExp` to build an id schema from, in any schema library.
  - `@n8io/baseline-authn`: `Actor` is a type only; the Zod schema of the same name is no longer exported. Zod is the package's own dependency now, not a peer.

  `@n8io/baseline-http` keeps its `zod` peer: it is built on `@hono/zod-openapi`.

  In the Template, the new `src/id-schema.ts` exports `idSchemaCreate`, the Zod schema built from `idPatternCreate`. Foo: `models/foo.ts` imports `idSchemaCreate` from `../../../id-schema.ts`, not from `@n8io/baseline-id`, and `ui/routes/foo-detail.tsx` parses the id with `Foo.shape.id`. When you upgrade, change that import in every Domain's `models/<domain>.ts` and anywhere else that imports `idSchemaCreate`.

  This Release is `app@5.0.0`, so it creates the tag `v5`. The Template's `ci.yml` calls `app-ci.yml@v5` and `dependabot-automerge.yml@v5`; `v4` stays frozen at `app@4.0.0`.

### Patch Changes

- Updated dependencies [3348934]
  - @n8io/baseline-logger@3.1.0

## 5.0.0

### Major Changes

- ef20aa0: Events go through one `Events` handle, whatever carries them, so moving Events from the queue to Pulsar changes one file in a Project instead of every Domain.

  `@n8io/baseline-queue` exports `Events` (`consumersSubscribe`, `consumersStart`, `publisherCreate(transaction)`, `isAlive`), `EventsPublisher` (`publish`, then `committed()` once the transaction has committed) and `queueEventsCreate(queue)`. `queueEventsPgBossCreate`, `QueueEvents`, `queueConsumersSubscribe` and `queueConsumersStart` are gone. `queueCreate`, `publisherCreate` and `queueInboxInsert` take a `QueueSql` (anything with `query(text, values?)`), so the package no longer has `pg` or `@types/pg` peers.

  `@n8io/baseline-pulsar` exports `pulsarCreate` (its `token` may now be `undefined`) and `pulsarEventsCreate(pulsar)`, which now returns that same `Events`. `PulsarEvents`, `pulsarConsumersSubscribe` and `pulsarConsumersStart` are gone; `send()` is `committed()`.

  In the Template, the new `src/events-open.ts` is the only file that names the transport, and `connectionsOpen` returns it as `connections.events`.

  When you upgrade:
  - In each Domain's `spi/<domain>-transaction.postgres.ts`, take `events: Events` in place of `queue: Queue`, create the publisher with `events.publisherCreate<<Domain>EventMap>(pgClient)`, and call `committed()` on it after `postgresTransactionRun` returns ok. Copy the shape from Foo.
  - In each Domain's `spi/index.ts`, read `connections.events` in place of `connections.queue`.
  - In `src/server.ts`, call `connections.events.consumersSubscribe([...])`. In `src/worker.ts`, call `events.consumersStart([...])` and report `queue.isAlive() && events.isAlive()`.
  - In tests that build a Postgres transaction, pass `queueEventsCreate(queue)`.
  - A Project already on Pulsar moves its client into `src/events-open.ts` as the pulsar README shows, and drops its other Pulsar wiring.

### Minor Changes

- 867f91e: Vendor-only settings have one way in. `postgresPoolCreate`, `postgresMigrate`, `queueCreate`, `queueMigrate`, `pulsarCreate` and `analyticsMixpanelCreate` take a `vendor` option, typed as the vendor's own settings and passed through: `ssl` for Postgres, pg-boss's tuning, OAuth2 or mTLS for Pulsar, Mixpanel's `host` for data residency. A Package's named options win, and `vendor` throws on the keys they set and on the ones that would do nothing. `vendor` is outside each Package's contract: it is not tested, and a vendor swap deletes it.

  In the Template, `docs/agents/vendor-settings.md` says when to use it, and architecture rule A12 allows the vendor factories only in `src/connections.ts`, `src/redis.ts` and the `src/*-open.ts` files.

  A factory that is one vendor's takes one options object: `analyticsMixpanelCreate({ token, vendor? })`, `cacheStoreRedisCreate({ redisClient })` and `liveHubRedisCreate({ redisClient })` replace their positional forms. When you upgrade, wrap the argument of those three calls.

### Patch Changes

- Updated dependencies [d63058e]
  - @n8io/baseline-logger@3.0.0

## 4.0.0

### Major Changes

- 1cc11af: Exports follow the full naming rule: factories end in `Create`, predicates end in `Is`, `Has` or `Can`, and every export starts with its package's name. No old names remain as aliases. Rename these imports:
  - authn: `authnRoutes` → `authnRoutesCreate`, `authnMiddleware` → `authnMiddlewareCreate`.
  - http: `httpErrorResponses` → `httpErrorResponsesCreate`, `httpErrorBody` → `httpErrorBodyCreate`, `httpProblemSchema` → `httpProblemSchemaCreate`.
  - id: `idSchema` → `idSchemaCreate`.
  - postgres: `postgresIdColumn` → `postgresIdColumnCreate`, `postgresTransaction` → `postgresTransactionRun`, `postgresUniqueViolation` → `postgresUniqueViolationIs`.
  - queue: `consumerCreate` → `queueConsumerCreate`, `consumersStart` → `queueConsumersStart`, `consumersSubscribe` → `queueConsumersSubscribe`, `scheduleCreate` → `queueScheduleCreate`, `schedulesRegister` → `queueSchedulesRegister`.
  - shutdown: `shutdownHandle` → `shutdownHandleCreate`.

### Patch Changes

- 5985c99: Docs match the code: the telemetry README shows the one preload file the Template uses (no `--experimental-loader`), the result README shows errors as `Error` subclasses with a `type` field, the queue Consumer example passes a machine Actor, the glossary adds Inbox and Repository, and `grafana/otel-lgtm` is pinned to a version tag.
- Updated dependencies [5985c99]
  - @n8io/baseline-result@1.1.1

## 3.0.0

### Major Changes

- 5467b94: Factories that build and return a thing now end in `Create`: `cacheMemory` is `cacheMemoryCreate`, `cacheRedis` is `cacheRedisCreate`, `queueEventsMemory` is `queueEventsMemoryCreate`, `queueEventsPgBoss` is `queueEventsPgBossCreate` and `pulsarEvents` is `pulsarEventsCreate`. There are no deprecated aliases; rename the imports.

### Minor Changes

- daecd9a: The @n8io/baseline-* packages publish publicly to npmjs, so installs need no npm token. Projects drop the `@n8io:registry` line from `.npmrc`, and the image builds with no `packages_token` secret.

### Patch Changes

- 6e5f6e7: baseline is open source under the MIT license, and every package declares `"license": "MIT"`. The template is fetched over plain HTTPS, so `domain-create` and `template-upgrade` no longer need a `gh` login; `app-create` needs one only to create the project repo.
- 793ad13: Each package ships a README on npmjs: what it does, how to install it, its exports, an example, and the env vars and peers it needs.
- Updated dependencies [daecd9a]
- Updated dependencies [6e5f6e7]
- Updated dependencies [793ad13]
  - @n8io/baseline-logger@2.1.0
  - @n8io/baseline-result@1.1.0

## 2.0.0

### Major Changes

- cbd9f72: `queueStop` is gone: call `queue.stop()`. `schedulesRegister` takes the composition root's `ENV` (any object; an item that is not a string is no override), so the Worker no longer reads `process.env`. The shutdown package no longer exports the `ShutdownOptions` type; server.ts and worker.ts use `ShutdownHandle`. The postgres and queue tests share one Postgres test setup in `test/postgres/`.

### Minor Changes

- f9e3433: New package `@n8io/baseline-pulsar`: Events and Consumers on Apache Pulsar 5, sent after the transaction commits, with the queue package's inbox for duplicates. Schedules stay on pg-boss. The queue package now exports `queueJobRun` and `queueRetryLimit`, which the pulsar package shares. The glossary's Event is now delivered once the change that caused it commits.

### Patch Changes

- Updated dependencies [b99f091]
  - @n8io/baseline-logger@2.0.0

## 1.0.0

### Major Changes

- 81a9ef4: First release of the twelve shared packages.

### Patch Changes

- Updated dependencies [81a9ef4]
  - @n8io/baseline-logger@1.0.0
  - @n8io/baseline-result@1.0.0
