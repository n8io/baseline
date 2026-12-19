# @n8io/baseline-analytics

## 6.0.3

### Patch Changes

- cf998c0: Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.

## 6.0.2

### Patch Changes

- 8b67c38: Log a failure that was swallowed (queue settle, worker stop and blocked-key check, live late subscribe, postgres pool end, LaunchDarkly provider close) through the Package's logger; every remaining ignored failure goes through `sharedPromiseIgnoreFailure`, which says why it is safe.
- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0
  - @n8io/baseline-logger@6.0.0

## 6.0.1

### Patch Changes

- 93e7ad4: Internal cleanup with no behavior change: type casts replaced by narrowing, and the span cleanup processor split into smaller functions.
- Updated dependencies [93e7ad4]
- Updated dependencies [b43cf6e]
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-logger@5.0.1
  - @n8io/baseline-shared@1.1.2

## 6.0.0

### Major Changes

- 890a574: `analyticsOpenpanelOrigin(apiUrl?)` becomes `analyticsOpenpanelOrigins({ vendor? })` and returns `readonly string[]`, the same shape as the feature-flags origins helpers: pass the `vendor` you give `analyticsOpenpanelCreate`.

### Patch Changes

- d0cea59: The README gains an animated diagram of an event's path from a committed change to OpenPanel, and its Example splits into a Server and a Browser example.
- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
  - @n8io/baseline-logger@5.0.0

## 5.0.0

### Major Changes

- c0828bb: OpenPanel has its own entry: `analyticsOpenpanelCreate`, `AnalyticsOpenpanelOptions` and `analyticsOpenpanelOrigin` move from the root to `@n8io/baseline-analytics/openpanel`. The root keeps only the vendor-neutral `Analytics`, `AnalyticsEvent`, `analyticsLoggerCreate` and `AnalyticsLoggerOptions`.

### Patch Changes

- c0828bb: Build every URL with the native URL API instead of joining strings, so the sign-in redirects, the OpenPanel track URL, the memory token call and the CLI login messages come out as before. Two visible changes: a query built for a sign-in redirect encodes a space as `+` (it was `%20`; both decode the same), and `sdkFetch`'s refusal reads `refusing to send a token to http://host, which is not https` (was `...host: it is not https`). `@n8io/baseline-authn-server` and `@n8io/baseline-authn-client` now depend on `@n8io/baseline-shared`.
- Updated dependencies [c0828bb]
  - @n8io/baseline-shared@1.1.1

## 4.1.0

### Minor Changes

- 831a66d: Add browser analytics to the Template. The root loader sends the public OpenPanel client ID, API URL and the Actor's id; `AnalyticsBrowser` opens `analyticsOpenpanelCreate` in browser mode (no secret), tracks `app.opened` and closes the client on `pagehide`, so buffered events leave with `fetch` keepalive. The CSP `connect-src` allows OpenPanel's origin while `OPENPANEL_CLIENT_ID` is set. The OpenPanel project must list the app's origin under Allowed domains. `@n8io/baseline-analytics` exports `analyticsOpenpanelOrigin(apiUrl?)` for that CSP entry.

## 4.0.0

### Major Changes

- 7bc0b95: Remove Mixpanel: `analyticsMixpanelCreate` is gone, and `analyticsOpenpanelCreate` is the only vendor adapter. The Template sends analytics events to OpenPanel when `OPENPANEL_CLIENT_ID` and `OPENPANEL_CLIENT_SECRET` are set (`OPENPANEL_API_URL` points it at a self-hosted OpenPanel), and `MIXPANEL_TOKEN` is no longer read. `analyticsOpen` takes `{ apiUrl?, clientId?, clientSecret?, steps }` instead of `token`.

### Minor Changes

- d00133d: Add `analyticsOpenpanelCreate({ clientId, clientSecret?, now?, vendor? })`, a runtime-neutral (Node and browser) adapter for OpenPanel behind the same `Analytics` port. It sends one `fetch` per event with at most 4 requests open, a breaker and a throttled drop warning. With `clientSecret` it runs in server mode; without one, in browser mode (client ID only, `keepalive`). `vendor.apiUrl` points it at a self-hosted OpenPanel.

## 3.1.1

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0

## 3.1.0

### Minor Changes

- 45a04ae: `analyticsMixpanelCreate` now batches up to 50 events per request (flushed every second, when full and on `close()`), keeps at most 4 requests open, and skips sends through a breaker while Mixpanel keeps failing. A batch that finds no free request, or the breaker open, is dropped and counted; the drops log as one warn per 10 s that carries the count.

### Patch Changes

- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0

## 3.0.1

### Patch Changes

- 8a03afb: The `vendor` key check in `analyticsMixpanelCreate` now calls `sharedVendorKeyRefused` from `@n8io/baseline-shared`. Behaviour is unchanged: the same `TypeError` for a `vendor` key other than `host`.
- 126f764: The package's logger is now built on its first use, not when the module loads, so a bad `LOG_LEVEL` no longer throws at import. The same `TypeError` is thrown by the first call that needs the logger.
- 6b596a6: The package's default logger now comes from `@n8io/baseline-logger`'s `loggerDefaultCreate`. Behaviour is unchanged: the logger is built on its first use, and a bad `LOG_LEVEL` throws the same `TypeError` there.
- Updated dependencies [8a03afb]
- Updated dependencies [b3a3a95]
- Updated dependencies [6b596a6]
- Updated dependencies [39c8e87]
  - @n8io/baseline-shared@0.1.2
  - @n8io/baseline-logger@4.1.0

## 3.0.0

### Major Changes

- ad5e91a: `ErrorTrackingSentryVendorOptions`, `AnalyticsMixpanelVendorOptions`, `FeatureFlagsLaunchDarklyVendorOptions` and `FeatureFlagsLaunchDarklyClientVendorOptions` are no longer exported, so no public type names a Sentry, Mixpanel or LaunchDarkly type. The `vendor` option of `errorTrackingSentryCreate`, `analyticsMixpanelCreate`, `featureFlagsLaunchDarklyCreate` and `featureFlagsLaunchDarklyClientCreate` takes the same keys as before: write the object inline in the Project's wiring file (`src/error-tracking-open.ts`, `src/analytics-open.ts`, `src/feature-flags-open.ts`), or take `NonNullable<FeatureFlagsLaunchDarklyOptions<D, K>["vendor"]>` and its like. A test now fails when an exported signature of these Packages names a Sentry, LaunchDarkly, OpenFeature or Mixpanel type.

### Minor Changes

- 0202e13: `sharedTimeRace` and `sharedTimeLimit` now wait the full duration for a delay over 2147483647 ms (they fired after about 1 ms), and `sharedTimeTimer` is new. Shutdown clears its default timers when a run ends. `queueMigrate` still waits as long as pg-boss's index builds take; a new optional `indexesDeadlineMs` makes it throw after that many ms, and sets no limit by default. `analyticsLoggerCreate` takes a `logger` option.

### Patch Changes

- Updated dependencies [f89d502]
  - @n8io/baseline-logger@4.0.0

## 2.1.1

### Patch Changes

- d5953b6: The `vendor.host` message ends `found "<host>"`. README: the `analyticsMixpanelCreate` row names what it refuses, and `properties?` is marked optional.
- Updated dependencies [d5953b6]
- Updated dependencies [f0993b4]
  - @n8io/baseline-logger@3.1.3

## 2.1.0

### Minor Changes

- bfb7735: analytics follows the shared Package rules. `AnalyticsMixpanelOptions` is exported, and `vendor` and `vendor.host` take `null`, which means the default. `analyticsMixpanelCreate` now throws a `TypeError` on a `vendor` key other than `host`, which did nothing before (the type already refused it), and its messages start with `analyticsMixpanelCreate:`. Every export has a doc comment, and the README names `analyticsLoggerCreate` as the Package's stand-in.
- e7bc75a: `AnalyticsEvent.properties` takes `null` (same as leaving it out). `analyticsMixpanelCreate` throws `TypeError("analyticsMixpanelCreate: token must not be empty")`. Adds the `test:unit` script.

### Patch Changes

- 84c85e1: README and doc comment wording: examples show their imports, Exports rows name each export, and glossary words read as the glossary writes them.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- Updated dependencies [e7bc75a]
- Updated dependencies [bfb7735]
- Updated dependencies [9a5b1a1]
  - @n8io/baseline-logger@3.1.2

## 2.0.1

### Patch Changes

- df8b85a: Rewrite the README: a bold promise, a Guarantees table, a short example, a testing note and the full reference folded below.
- Updated dependencies [df8b85a]
  - @n8io/baseline-logger@3.1.1

## 2.0.0

### Major Changes

- a61f217: Every handle that must be closed now has `[Symbol.asyncDispose]`, which calls its named close, so `await using` closes it however its block ends: `LiveHub` (`close`), `Queue` (`stop`), `HealthServer` (`close`), `Analytics` (`close`), `Pulsar` (`close`) and `PostgresPool` (`end`; the type is now pg's pool plus `AsyncDisposable`, and `postgresPoolCreate` adds the method to the pool it returns). The named methods stay.

  Breaking for code that builds one of these handles by hand, such as a test fake typed `LiveHub` or `Analytics`, or a raw `pg.Pool` passed where a `PostgresPool` is expected: add `[Symbol.asyncDispose]`, or build the pool with `postgresPoolCreate`.

  In the Template, `docs/agents/using.md` states the rule: use `using` for a resource that lives for one block (a test, a script step, a short helper); the shutdown package owns everything that lives as long as the process.

### Patch Changes

- Updated dependencies [3348934]
  - @n8io/baseline-logger@3.1.0

## 1.0.0

### Major Changes

- fedd96f: Add `@n8io/baseline-analytics`: analytics events sent to Mixpanel after commit, without blocking the request. The Template tracks `foo.created`, reads an optional `MIXPANEL_TOKEN` (without it, events go to the debug log and are not sent), and removes it all with `pnpm piece-remove analytics`.

### Minor Changes

- 867f91e: Vendor-only settings have one way in. `postgresPoolCreate`, `postgresMigrate`, `queueCreate`, `queueMigrate`, `pulsarCreate` and `analyticsMixpanelCreate` take a `vendor` option, typed as the vendor's own settings and passed through: `ssl` for Postgres, pg-boss's tuning, OAuth2 or mTLS for Pulsar, Mixpanel's `host` for data residency. A Package's named options win, and `vendor` throws on the keys they set and on the ones that would do nothing. `vendor` is outside each Package's contract: it is not tested, and a vendor swap deletes it.

  In the Template, `docs/agents/vendor-settings.md` says when to use it, and architecture rule A12 allows the vendor factories only in `src/connections.ts`, `src/redis.ts` and the `src/*-open.ts` files.

  A factory that is one vendor's takes one options object: `analyticsMixpanelCreate({ token, vendor? })`, `cacheStoreRedisCreate({ redisClient })` and `liveHubRedisCreate({ redisClient })` replace their positional forms. When you upgrade, wrap the argument of those three calls.

### Patch Changes

- Updated dependencies [d63058e]
  - @n8io/baseline-logger@3.0.0
