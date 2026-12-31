# @n8io/baseline-error-tracking

## 3.3.0

### Minor Changes

- e8ffb4d: Error reports say which release, entry point and queue or Schedule failed, and name a thrown object by its class and code. The image build passes the commit as `APP_RELEASE`. If you build the image yourself, pass `--build-arg APP_RELEASE=<commit>`, and keep the `build-args` line in `image-publish.yml` and `deploy.yml`.
- 873dacf: A failed migrate now sends an Error report, and the page's Error reports name the release. To give the browser build the release, set `APP_RELEASE` when you build it (`APP_RELEASE=<commit> pnpm build`); the image build already does with `--build-arg APP_RELEASE=<commit>`.

### Patch Changes

- Updated dependencies [e8ffb4d]
  - @n8io/baseline-logger@6.3.0

## 3.2.0

### Minor Changes

- ac61c05: An Error report says what failed instead of only "Error" (#1413). Its title is the class name and the message the error was logged with, which is fixed text, then the error's `code`; each cause shows its own code. The error's own message still never leaves the process. A Project gets the log message by handing it on, as `app@32.0.0:apps/app/src/error-tracking-open.ts` does in `loggerErrorListen`.

  `log-message-literal` is stricter: a log's message must be a string written in the call, or a choice between such strings. `error.message`, a template literal, a function's result or, beside fields, a variable is refused; put the value in the fields.

  The queue's warnings from pg-boss are now logged as "Queue warning; the queue keeps working", with pg-boss's own text in `queueWarning.message`. An alert that matched that text must match the field.

### Patch Changes

- Updated dependencies [ac61c05]
  - @n8io/baseline-logger@6.2.0

## 3.1.0

### Minor Changes

- fbbc926: Reports errors in the page (#1218). `errorTrackingSentryBrowserCreate` from the new `sentry-browser` entry posts them to a path on your own origin, and `errorTrackingSentryRelayCreate` answers that path: it logs each one without messages, typed values, queries or IP addresses, so any log platform has it, and with a `dsn` sends it to Sentry too.

## 3.0.5

### Patch Changes

- cf998c0: Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.

## 3.0.4

### Patch Changes

- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0
  - @n8io/baseline-logger@6.0.0

## 3.0.3

### Patch Changes

- b43cf6e: Three internals lose their type casts: `loggerTestRecord` swaps the method with `Reflect.set`, the Error report allowlist copies and trims the event, and `telemetryUseCasesTrace` fills a typed copy of the Use cases. No behavior change.
- bb5adfa: Replace home-grown shapes with open standards. Every 401 now carries a `WWW-Authenticate` challenge (RFC 9110 15.5.2), `Bearer error="invalid_token"` for a bad bearer token (RFC 6750). Logs use OpenTelemetry names (`http.route`, `http.response.status_code`), enforced by the new `log-field-semconv` lint rule. Redis reconnects wait a full-jitter exponential delay. The feature-flags domain name is a UUID, and the SDK builds its request URL with the URL API.
- Updated dependencies [93e7ad4]
- Updated dependencies [b43cf6e]
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-logger@5.0.1
  - @n8io/baseline-shared@1.1.2

## 3.0.2

### Patch Changes

- aebe4a0: Updates dependencies to their latest minor and patch releases.

## 3.0.1

### Patch Changes

- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
  - @n8io/baseline-logger@5.0.0

## 3.0.0

### Major Changes

- c0828bb: Sentry has its own entry: `errorTrackingSentryCreate` and `ErrorTrackingSentryOptions` move from the root to `@n8io/baseline-error-tracking/sentry`. The root keeps only the vendor-neutral `ErrorTracking`.

### Patch Changes

- Updated dependencies [c0828bb]
  - @n8io/baseline-shared@1.1.1

## 2.0.3

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0

## 2.0.2

### Patch Changes

- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0

## 2.0.1

### Patch Changes

- 8a03afb: The `vendor` key check in `errorTrackingSentryCreate` now calls `sharedVendorKeyRefused` from `@n8io/baseline-shared`. Behaviour is unchanged: the same `TypeError` for a `vendor` key other than `release`, `dist` and `sampleRate`.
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

### Minor Changes

- c38b1ad: `shutdownHandleCreate` takes `host.logger` and `errorTrackingSentryCreate` takes `logger`, each defaulting to the Package logger, so a test passes a plain object instead of reassigning a method of the logger.

### Patch Changes

- Updated dependencies [f89d502]
  - @n8io/baseline-logger@4.0.0

## 1.1.1

### Patch Changes

- d5953b6: README folds are tidied.
- Updated dependencies [d5953b6]
- Updated dependencies [f0993b4]
  - @n8io/baseline-logger@3.1.3

## 1.1.0

### Minor Changes

- bfb7735: error-tracking follows the shared Package rules. `vendor` takes `null`, which means the default. `errorTrackingSentryCreate`'s `TypeError` messages start with `errorTrackingSentryCreate:`. Every export has a doc comment, and the README example guards an unset `SENTRY_DSN` and tells a Project how to test code that reports, with no stubs.

### Patch Changes

- e7bc75a: Internal names and tests tidied; adds the `test:unit` script so root `pnpm test:unit` runs this Package's tests.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- Updated dependencies [e7bc75a]
- Updated dependencies [bfb7735]
- Updated dependencies [9a5b1a1]
  - @n8io/baseline-logger@3.1.2

## 1.0.1

### Patch Changes

- df8b85a: Rewrite the README: a bold promise, a Guarantees table, a short example, an animated diagram, a testing note and the full reference folded below.
- Updated dependencies [df8b85a]
  - @n8io/baseline-logger@3.1.1

## 1.0.0

### Major Changes

- 3348934: Add `@n8io/baseline-error-tracking`: Error reports sent to Sentry (through `@sentry/core`) with their class name, stack, cause chain, error code and trace id, never their message. `@n8io/baseline-logger` gains `loggerErrorListen`, which hears every error logged at error or fatal, so the Template reports HTTP 500s, failed jobs and crashes without changing a caller. The Template reads an optional `SENTRY_DSN` (without it, errors are only logged) and removes it all with `pnpm piece-remove error-tracking`.

### Patch Changes

- Updated dependencies [3348934]
  - @n8io/baseline-logger@3.1.0
