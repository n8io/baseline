# @n8io/baseline-redis

## 2.2.1

### Patch Changes

- f0a5efd: The Redis client logs its errors at most once per 30 s, with how many went unlogged, so an outage is not one line and one error report per attempt.
- Updated dependencies [8aa967e]
- Updated dependencies [6ddc72b]
- Updated dependencies [c7a9029]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0
  - @n8io/baseline-logger@6.1.0

## 2.2.0

### Minor Changes

- cf998c0: Log one info line when the Postgres pool is created, the Redis client connects and the Queue starts, so a boot shows what each Package opened (no URLs).

### Patch Changes

- cf998c0: Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.

## 2.1.3

### Patch Changes

- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0
  - @n8io/baseline-logger@6.0.0

## 2.1.2

### Patch Changes

- bb5adfa: Replace home-grown shapes with open standards. Every 401 now carries a `WWW-Authenticate` challenge (RFC 9110 15.5.2), `Bearer error="invalid_token"` for a bad bearer token (RFC 6750). Logs use OpenTelemetry names (`http.route`, `http.response.status_code`), enforced by the new `log-field-semconv` lint rule. Redis reconnects wait a full-jitter exponential delay. The feature-flags domain name is a UUID, and the SDK builds its request URL with the URL API.
- Updated dependencies [93e7ad4]
- Updated dependencies [b43cf6e]
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-logger@5.0.1
  - @n8io/baseline-shared@1.1.2

## 2.1.1

### Patch Changes

- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
  - @n8io/baseline-logger@5.0.0

## 2.1.0

### Minor Changes

- be8078d: `RedisConnection` adds `decr`, `evalSha` and `scriptLoad`, the commands a Lua-script rate limit store sends.

### Patch Changes

- Updated dependencies [c91b401]
- Updated dependencies [c91b401]
- Updated dependencies [c91b401]
  - @n8io/baseline-logger@4.2.1
  - @n8io/baseline-shared@1.1.0

## 2.0.0

### Major Changes

- 881eaa6: A store call that times out is now aborted: the client rejects it and drops it if it is not yet sent (one already sent still runs on the server, its reply discarded). `sharedTimeLimit` takes `work` as a function of an `AbortSignal` and aborts the signal with the `TimeoutError`. The Redis cache store and the Redis live hub send each command through `withAbortSignal`, so their Redis clients need that method (a node-redis client has it), and `RedisConnection` now has it too.

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0

## 1.2.3

### Patch Changes

- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0

## 1.2.2

### Patch Changes

- 18c2f4c: `redisClientCreate` checks the `url` scheme with `sharedConnectionSchemeAssert` from `@n8io/baseline-shared`. The `TypeError` text is unchanged, and a scheme in any case and whitespace around the URL are still accepted. A `url` such as `redis:x` or `redis:/h`, which `new URL` parsed, is now refused as one that does not start with `redis://` or `rediss://`, as a Postgres URL already was.
- Updated dependencies [18c2f4c]
- Updated dependencies [18c2f4c]
- Updated dependencies [6dca90d]
  - @n8io/baseline-shared@0.1.3
  - @n8io/baseline-logger@4.2.0

## 1.2.1

### Patch Changes

- 126f764: The package's logger is now built on its first use, not when the module loads, so a bad `LOG_LEVEL` no longer throws at import. The same `TypeError` is thrown by the first call that needs the logger.
- 6b596a6: The package's default logger now comes from `@n8io/baseline-logger`'s `loggerDefaultCreate`. Behaviour is unchanged: the logger is built on its first use, and a bad `LOG_LEVEL` throws the same `TypeError` there.
- Updated dependencies [8a03afb]
- Updated dependencies [b3a3a95]
- Updated dependencies [6b596a6]
- Updated dependencies [39c8e87]
  - @n8io/baseline-shared@0.1.2
  - @n8io/baseline-logger@4.1.0

## 1.2.0

### Minor Changes

- 0a1b36a: `@n8io/baseline-redis`: `RedisClient` is now a Package-owned type, `RedisConnection` plus `AsyncDisposable`, that lists only the commands the cache store and the live hub send and the lifecycle calls; it is no longer node-redis's `RedisClientType`. Code that ran another command on it (`ping`, `clientList`) moves to an adapter that builds its own client. `RedisClientVendorOptions` is no longer exported; write the `vendor` object inline in `src/redis-open.ts`.

  `@n8io/baseline-postgres`: `PostgresPoolVendorOptions` and `PostgresMigrateVendorOptions` are no longer exported; write the `vendor` object inline in `src/connections.ts` and `src/migrate.ts`, or take `NonNullable<PostgresPoolOptions["vendor"]>`. `PostgresPool` and `PostgresClient` still are pg's types, because Drizzle's `drizzle({ client })` takes only those.

### Patch Changes

- Updated dependencies [0202e13]
- Updated dependencies [f89d502]
  - @n8io/baseline-shared@0.1.1
  - @n8io/baseline-logger@4.0.0

## 1.1.2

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

## 1.1.1

### Patch Changes

- d5953b6: redisClientCreate prints a refused scheme with `://` (`found "http://"`), as postgres does. README: the `redisClientCreate` row says what it rejects.
- Updated dependencies [d5953b6]
- Updated dependencies [f0993b4]
  - @n8io/baseline-logger@3.1.3

## 1.1.0

### Minor Changes

- e7bc75a: `redisClientCreate` refuses a bad `url` when called: `redisClientCreate: url is not a valid URL`, or `redisClientCreate: url must start with redis:// or rediss://, found "<scheme>"`.

### Patch Changes

- 84c85e1: README and doc comment wording: examples show their imports, Exports rows name each export, and glossary words read as the glossary writes them.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- 3af66e4: A refused `vendor` key's `TypeError` message now starts with `redisClientCreate:`, and the README lists `url` among the refused keys in an Exports table.
- Updated dependencies [e7bc75a]
- Updated dependencies [bfb7735]
- Updated dependencies [9a5b1a1]
  - @n8io/baseline-logger@3.1.2

## 1.0.1

### Patch Changes

- e1fafaf: Rewrite the README: a promise, an animated diagram, a Guarantees table, a short example and the reference folded below.
- Updated dependencies [df8b85a]
  - @n8io/baseline-logger@3.1.1

## 1.0.0

### Major Changes

- 92e9814: Add `@n8io/baseline-redis`: `redisClientCreate({ url, vendor? })` opens the one Redis connection the cache and live updates share, with the startup and reconnect behaviour the Template used to hand-roll (fail at startup within 3 s, then reconnect for good; the `error` event always listened to). The Template's `src/redis.ts` becomes `src/redis-open.ts`, which only turns `CACHE_URL` into a client and its shutdown step, and the app no longer depends on `redis` directly.

  To upgrade: when `pnpm template-upgrade` conflicts on `src/redis.ts`, delete it and `src/redis.redis.test.ts`, and move any setting you changed there to `vendor` in `src/redis-open.ts`. Take `architecture-test-rules.ts` from the Template as it is.
