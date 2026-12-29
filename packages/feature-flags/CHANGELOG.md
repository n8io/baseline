# @n8io/baseline-feature-flags

## 4.0.4

### Patch Changes

- 0773ab7: A server flag with a wrong type, a value outside `values` or a failing schema is reported once, not on every read. It is reported again after it reads well or fails for another of those three reasons.
- Updated dependencies [8aa967e]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0

## 4.0.3

### Patch Changes

- 8b67c38: Log a failure that was swallowed (queue settle, worker stop and blocked-key check, live late subscribe, postgres pool end, LaunchDarkly provider close) through the Package's logger; every remaining ignored failure goes through `sharedPromiseIgnoreFailure`, which says why it is safe.
- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0

## 4.0.2

### Patch Changes

- f6b7a40: The Flipt test evaluator no longer casts an attachment: a value that is not an object is no attachment.
- ef61a96: The test flag declarations of feature-flags and the breaker types of shared carry a doc comment that ships in the `.d.ts`. No behavior change; the `featureFlagsDefine` error message is built in one place and reads the same.
- bb5adfa: Replace home-grown shapes with open standards. Every 401 now carries a `WWW-Authenticate` challenge (RFC 9110 15.5.2), `Bearer error="invalid_token"` for a bad bearer token (RFC 6750). Logs use OpenTelemetry names (`http.route`, `http.response.status_code`), enforced by the new `log-field-semconv` lint rule. Redis reconnects wait a full-jitter exponential delay. The feature-flags domain name is a UUID, and the SDK builds its request URL with the URL API.
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-shared@1.1.2

## 4.0.1

### Patch Changes

- c0757b8: The README now shows in a diagram how one declaration feeds every surface, and its Example shows the declaration with a Server, a Browser and a test stand-in use.

## 4.0.0

### Major Changes

- f85e8c2: The Flipt helpers (`featureFlagsFliptContext`, `featureFlagsFliptContextEntityIdAnonymous`, `featureFlagsFliptRead` and their types) move from the neutral `@n8io/baseline-feature-flags/adapter` to `@n8io/baseline-feature-flags/adapter-flipt`, so the neutral entry names no vendor. Import them from the new subpath.

### Patch Changes

- Updated dependencies [c0828bb]
  - @n8io/baseline-shared@1.1.1

## 3.1.0

### Minor Changes

- 565f3ed: Add Flipt as a second flag vendor. `featureFlagsServerFliptCreate` (`@n8io/baseline-feature-flags-server/flipt`) and `featureFlagsBrowserFliptCreate` (`@n8io/baseline-feature-flags-browser/flipt`) run on `@flipt-io/flipt-client-js` in streaming mode, with `featureFlagsBrowserFliptOrigins` for the CSP. The `actor` kind's id is Flipt's entity id, other kinds flatten to `<kind>.<attribute>` strings, a context without that kind has the entity id `anonymous`, a number flag reads the attachment object's `value` or a numeric variant key, an object flag reads the attachment object, a flag's default variant is its value, and a start Flipt did not answer is retried. The shared read and context code lives in `@n8io/baseline-feature-flags/adapter`. Every vendor peer is now optional, so a Project installs only its vendor's. The server's `feature_flag.evaluation` record names its provider (`launchdarkly` or `flipt`), and the package descriptions no longer say LaunchDarkly only.

### Patch Changes

- 7a77135: Document choosing between LaunchDarkly and Flipt, what Flipt does not do, the WebAssembly CSP source and a fresh Flipt's first start.

## 3.0.2

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0

## 3.0.1

### Patch Changes

- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0

## 3.0.0

### Major Changes

- a2ac148: The server, browser and React surfaces move out of this Package into their own Packages, so each one declares only the peers it imports. This Package keeps the declarations, the types, `featureFlagsFallbackCreate` and `/testing`, and now has no peer dependencies (it had eight optional ones). It drops its `@n8io/baseline-logger` dependency, and gains `/adapter`, the engines an adapter Package wraps.

  Migration: install the surface Packages you use, then change each import and the names it brings. Every export starts with its new Package's name; the options, the return values and the behaviour do not change.

  | Before (`@n8io/baseline-feature-flags/…`)                                             | After                                                                                    |
  | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
  | `/launchdarkly`: `featureFlagsLaunchDarklyCreate`                                     | `@n8io/baseline-feature-flags-server`: `featureFlagsServerLaunchDarklyCreate`            |
  | `/launchdarkly`: `FeatureFlagsLaunchDarklyOptions`                                    | `@n8io/baseline-feature-flags-server`: `FeatureFlagsServerLaunchDarklyOptions`           |
  | `/launchdarkly/client`: `featureFlagsLaunchDarklyClientCreate`                        | `@n8io/baseline-feature-flags-browser`: `featureFlagsBrowserLaunchDarklyCreate`          |
  | `/launchdarkly/client`: `FeatureFlagsLaunchDarklyClientOptions`                       | `@n8io/baseline-feature-flags-browser`: `FeatureFlagsBrowserLaunchDarklyOptions`         |
  | `/launchdarkly/origins`: `featureFlagsLaunchDarklyClientOrigins`                      | `@n8io/baseline-feature-flags-browser/origins`: `featureFlagsBrowserLaunchDarklyOrigins` |
  | `/react`: `featureFlagsReactCreate`, `FeatureFlagsReact`, `FeatureFlagsProviderProps` | `@n8io/baseline-feature-flags-react`: the same names                                     |

  ```sh
  pnpm add @n8io/baseline-feature-flags-server @n8io/baseline-feature-flags-browser @n8io/baseline-feature-flags-react
  ```

  The vendor SDKs become required peers of the Package that imports them: `@launchdarkly/node-server-sdk`, `@launchdarkly/openfeature-node-server`, `@openfeature/server-sdk` and `@opentelemetry/api` for `-server`; `@launchdarkly/js-client-sdk`, `@openfeature/launchdarkly-client-provider` and `@openfeature/web-sdk` for `-browser`; `react` for `-react`. A Project that already installed them needs nothing more. The `feature_flag.evaluation` log records now carry the instrumentation scope `@n8io/baseline-feature-flags-server`; a query that filters on the old scope `@n8io/baseline-feature-flags` needs the new name.

### Patch Changes

- Updated dependencies [18c2f4c]
- Updated dependencies [6dca90d]
  - @n8io/baseline-shared@0.1.3

## 2.0.1

### Patch Changes

- 126f764: The package's logger is now built on its first use, not when the module loads, so a bad `LOG_LEVEL` no longer throws at import. The same `TypeError` is thrown by the first call that needs the logger.
- 6b596a6: The package's default logger now comes from `@n8io/baseline-logger`'s `loggerDefaultCreate`. Behaviour is unchanged: the logger is built on its first use, and a bad `LOG_LEVEL` throws the same `TypeError` there.
- Updated dependencies [8a03afb]
- Updated dependencies [b3a3a95]
- Updated dependencies [6b596a6]
- Updated dependencies [39c8e87]
  - @n8io/baseline-shared@0.1.2
  - @n8io/baseline-logger@4.1.0

## 2.0.0

### Major Changes

- ad5e91a: `ErrorTrackingSentryVendorOptions`, `AnalyticsMixpanelVendorOptions`, `FeatureFlagsLaunchDarklyVendorOptions` and `FeatureFlagsLaunchDarklyClientVendorOptions` are no longer exported, so no public type names a Sentry, Mixpanel or LaunchDarkly type. The `vendor` option of `errorTrackingSentryCreate`, `analyticsMixpanelCreate`, `featureFlagsLaunchDarklyCreate` and `featureFlagsLaunchDarklyClientCreate` takes the same keys as before: write the object inline in the Project's wiring file (`src/error-tracking-open.ts`, `src/analytics-open.ts`, `src/feature-flags-open.ts`), or take `NonNullable<FeatureFlagsLaunchDarklyOptions<D, K>["vendor"]>` and its like. A test now fails when an exported signature of these Packages names a Sentry, LaunchDarkly, OpenFeature or Mixpanel type.

### Patch Changes

- bf298ac: Split the oversized feature-flags modules into one module per concern: resolve types, schema validation and the fallback, evaluation and recovery reports leave `feature-flags-resolve.ts`; the definition, server and client types leave their factories; the LaunchDarkly adapter's options, evaluation report and read mapping get their own modules. The public exports and behavior are unchanged, so this is a patch.
- Updated dependencies [0202e13]
- Updated dependencies [f89d502]
  - @n8io/baseline-shared@0.1.1
  - @n8io/baseline-logger@4.0.0

## 1.1.0

### Minor Changes

- 8745155: Tidy feature flags and secure headers.
  - http: remove the `httpSecureHeaders` constant. Use `httpSecureHeadersCreate()` (same headers, no extra origins).
  - feature-flags: drop the unused `@openfeature/core` peer and the `@n8io/baseline-telemetry` dependency (the evaluation log record now goes through `@opentelemetry/api`, an optional peer of the server adapter); add the `/launchdarkly/origins` entry so a server loads the CSP origins without the browser SDKs (`/launchdarkly/client` still re-exports it); throw a `TypeError` from both factories on an empty key or a `readyTimeoutMs` that is not a whole number of milliseconds from 1 to 2147483647 (0, negative and fractional values were accepted before, and now fail at boot); record evaluations under the instrumentation scope `@n8io/baseline-feature-flags` instead of `@n8io/baseline-telemetry`; export `FeatureFlagsFallbackOptions`, `FeatureFlagsOnFallback` and `FeatureFlagsLaunchDarklyClientVendorOptions`.
  - feature-flags, sdk, live, authn: add `sideEffects: false` so bundlers can tree-shake them.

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

## 1.0.0

### Major Changes

- 0656a01: New Package: declare feature flags once with `featureFlagsDefine`, read them typed with a safe fallback, and test with in-memory flags from `/testing`.

### Minor Changes

- c470b6a: `featureFlagsLaunchDarklyClientOrigins({ vendor? })` from `/launchdarkly/client` returns the origins the browser client reaches (LaunchDarkly's own, or those of `vendor.baseUri`, `vendor.streamUri` and `vendor.eventsUri`), for the page's CSP `connect-src`. Without them the browser blocks every LaunchDarkly request and each flag reads as its fallback.
- 35a01d4: The server's LaunchDarkly flags now record every read as the OpenTelemetry `feature_flag.evaluation` log record (key, provider name, reason, variant or a small value, `error.type` on a fallback), found by the request's trace and never carrying a context. A flag service outage is logged once when it starts and once when reads recover, not on every read. `@n8io/baseline-telemetry/feature-flag` is the new entry that records it.
- f5a3df9: The React layer on `/react`: `featureFlagsReactCreate(flagDefs)` returns a typed `FeatureFlagsProvider` and `useFeatureFlag`. The hook re-renders only for its own flag, keeps object flags referentially stable, and returns the declared fallback on the server.

### Patch Changes

- 9e9a446: README: declaring flags, the server, browser and React, shutdown, extending kinds (`customer`, `worker`), errors and fallbacks, and the OpenTelemetry evaluation record.
- 83199aa: The server and browser flags: reads never throw and fall back with a logged reason, `ready` never rejects, browser snapshots are stable and notify only the flags that changed, and in-memory flags for tests from `/testing`.
- d39806b: `featureFlagsFallbackCreate`: the server's flags with no flag service, answering every read with the flag's declared fallback, for a Project that has not set up a vendor.
- c1e2bdb: The LaunchDarkly browser adapter on `/launchdarkly/client`: `featureFlagsLaunchDarklyClientCreate` opens the browser's flags with live updates, a ready status that never rejects, and one OpenFeature domain per client.
- 8629dd4: The LaunchDarkly server adapter on `/launchdarkly`: `featureFlagsLaunchDarklyCreate` maps kinds to a multi-kind context, runs in its own OpenFeature domain, never blocks boot, and falls back with a logged reason.
- Updated dependencies [35a01d4]
  - @n8io/baseline-telemetry@2.1.0
