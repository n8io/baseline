# Vendor settings

Read when a Project needs a setting only the vendor behind a Package has: TLS for Postgres, an OpenPanel API URL, a Sentry sample rate.

A Package's named options keep working when the vendor behind it changes. Everything else reaches the vendor in one of two ways, and only from the `src/*-open.ts` files and `src/migrate.ts`.

## One wiring file per piece, and no vendor anywhere else

A vendor swap must never change a caller. So a vendor's name, its environment variables and its shaped settings appear in one `src/*-open.ts` file per piece (plus `.env.schema`, scripts, docs and tests), and nowhere else; A36 fails any other non-test file under `src/` that contains `OpenPanel`, `Sentry`, `LaunchDarkly` or `Flipt` in any case, in code, strings, comments or env keys.

- An open file takes `env` (a `...Env` type of the variables it reads, which `ENV` fits) and `steps`, and returns neutral handles (`analytics`, `featureFlags`, the steps with its close added): `analyticsOpen({ env, steps })`, `errorTrackingOpen({ env, steps })`, `featureFlagsOpen({ env, steps })`. `src/connections.ts` passes `ENV` and names no vendor.
- What the browser needs comes from a `...OpenSettingsGet({ env })` in the same file: an opaque `client` record of public strings (null when there is no client), and `origins` for the CSP's `connect-src`, plus `scriptSrc` and `proxy` where the piece needs them. A proxy's `headers` are the vendor-shaped headers it sends upstream; the route forwards them without knowing what they mean. `src/server.ts` calls those and sets `client` in the load context; the root loader sends `{ actorId, settings }` to the page; the UI carries it without reading a key.
- One browser file (`src/*-browser-open.ts`) reads the keys of `client`, imports the vendor's browser entry dynamically and returns a neutral handle.
- To change vendor, edit the piece's open files and `.env.schema`; no caller changes.

## You build it

Where the vendor hands out an object to talk to it, your file builds that object and passes it to the Package, so every setting is open to you. The queue takes the Postgres pool this way, and `cacheStoreRedisCreate({ redisClient })` and `liveHubRedisCreate({ redisClient })` take any connected client that fits the Package's structural `RedisConnection` type (a node-redis client does). `src/redis-open.ts` gets that client from `redisClientCreate`, whose `vendor` option (below) covers most settings; only for what it does not open (Sentinel, Cluster) do you `pnpm add redis` and build the client there yourself.

## The `vendor` option

Where the Package has to build that object itself, its factory takes one more option, always named `vendor`, typed as the vendor's own settings and passed straight through:

```ts
// src/database-open.ts
postgresPoolCreate({
	databaseUrl: ENV.DATABASE_URL,
	vendor: { idleTimeoutMillis: 30_000, ssl: { ca } },
});
```

| Factory                                | `vendor` is                                            | Where to call it             |
| -------------------------------------- | ------------------------------------------------------ | ---------------------------- |
| `postgresPoolCreate`                   | pg's pool settings                                     | `src/database-open.ts`       |
| `postgresMigrate`                      | pg's client settings, for its own connection           | `src/migrate.ts`             |
| `queueMigrate`, `queueSchedulesSync`   | pg-boss's `ssl`, `application_name`, `options`         | `src/migrate.ts`             |
| `queueCreate`                          | pg-boss's intervals, warnings and retention            | `src/queue-open.ts`          |
| `analyticsOpenpanelCreate`             | OpenPanel's settings (`apiUrl`)                        | `src/analytics-open.ts`      |
| `errorTrackingSentryCreate`            | Sentry's init options (`release`, `sampleRate`)        | `src/error-tracking-open.ts` |
| `featureFlagsServerLaunchDarklyCreate` | LaunchDarkly's SDK options (`baseUri`, `proxyOptions`) | `src/feature-flags-open.ts`  |
| `featureFlagsServerFliptCreate`        | Flipt's client options (`reference`, `logger`)         | `src/feature-flags-open.ts`  |
| `redisClientCreate`                    | node-redis's client settings (`socket.ca`)             | `src/redis-open.ts`          |

Each vendor factory is imported from its Package's vendor subpath (`@n8io/baseline-analytics/openpanel`, `@n8io/baseline-error-tracking/sentry`, `@n8io/baseline-feature-flags-server/launch-darkly`); a Package's root names no vendor.

Rules:

- A named option wins. `vendor` throws on a key that a named option sets, that the Package depends on, or that would do nothing, and the error says where the setting belongs.
- Postgres reads TLS from one place. With `sslmode` or another `ssl*` parameter in `DATABASE_URL`, pg ignores `vendor.ssl`, so the Package refuses the pair. A Project that sets `vendor.ssl` on the pool passes the same to `postgresMigrate`, `queueMigrate` and `queueSchedulesSync`.
- Leave a key out to leave it unset. `vendor: { ssl: undefined }` is a type error; spread it in instead: `vendor: { ...(ca ? { ssl: { ca } } : {}) }`.
- `vendor` is outside what the Package promises. The Package does not test it, and a vendor swap deletes it. Search for `vendor:` to see what a swap must solve again.
- Never reach a vendor from a bounded context, the UI or an entry point. Architecture rule A12 allows these factories only in the `src/*-open.ts` files, and A36 bans a vendor's name anywhere else in `src/`. For a vendor-only call at run time (a Redis command, say), write an adapter of your own in `adapters/outbound/` behind a port, built on what `connections` holds.
- The logger and telemetry have no `vendor` option: both start from the environment before any of these files run.
- A setting every Project needs is not a `vendor` setting. Ask for a named option.
