# @n8io/baseline-http

## 9.0.0

### Major Changes

- 92c457c: A QUERY route that sets `"x-query-get": true` now makes the router's `openapi()` throw a `TypeError` at boot, naming the route, when its body is not an object schema or has a body field a query string cannot carry (nested, a mixed union, `z.date()`, `z.coerce.date()`, among others). Before, such a route answered its GET with a 404, except a union of text and a `z.date()`, whose GET read the text and now throws. Nullable lists are read as lists now. A Project with a route that throws must change the body schema or drop the `x-query-get` flag.

### Patch Changes

- 5b15531: `httpForwardedParse` returns no elements for a header with an unterminated quote, so a client cannot hide a proxy's element and pick its own rate-limit address.
- Updated dependencies [6ddc72b]
- Updated dependencies [c7a9029]
  - @n8io/baseline-logger@6.1.0

## 8.4.0

### Minor Changes

- ea4c236: `httpSecureHeadersCreate` takes `permissionsPolicy`, so an app can let its own pages use the camera, microphone, location, payment or USB: `{ camera: ["self"] }`. All five stay denied without it (#1216).

## 8.3.0

### Minor Changes

- 97cec1f: `httpErrorBodyCreate({ type, extensions }, status)` adds a Project's own members to a problem body, such as `{ field: "email" }` (RFC 9457 3.2). A standard member (`type`, `status`, `title`, `code`, `instance`, `traceId`) is never replaced, and the trace id stays.
- 2dc1655: Page form posts work behind a proxy that ends TLS (#1243). React Router compares a post's `Origin` with the request's URL, which named the proxy's plain http hop, and answered 400. `httpPublicOriginCreate({ origin })` gives the pages each request on `APP_URL`'s origin, never one the client chooses.

## 8.2.0

### Minor Changes

- 818a205: `httpSecureHeadersCreate` takes `imgSrc`, `styleSrc` and `workerSrc`. Each adds that CSP directive with `'self'` and the sources given, so a page that shows an identity provider's avatars or starts a service worker no longer has to rewrite the header; without them the policy is the same as before.

## 8.1.0

### Minor Changes

- e6d5cf4: Support Hono 5: `httpRouteName` and `httpErrorHandle` read the answering route's pattern through `hono/route` instead of the removed `c.req.routePath`.

## 8.0.0

### Major Changes

- 24d80ab: A problem body's `type` is now the URN `urn:baseline:problem:<kebab-code>` (it was the relative `/problems/<kebab-code>`), and a body carries `instance`, `urn:baseline:trace:<traceId>`, whenever it carries `traceId`. A Project that reads or asserts on the old `type` changes it, and regenerates `clients/sdk/`.

### Minor Changes

- 24d80ab: `httpForwardedParse` and `httpForwardedNodeAddress` read an RFC 7239 `Forwarded` header. `TRUSTED_PROXY_HEADER` (`x-forwarded-for` by default, or `forwarded`) names the header the rate limit reads the client IP from when `TRUSTED_PROXY_COUNT` is above 0; an entry that is not an IP falls back to the socket address.

### Patch Changes

- Updated dependencies [8b67c38]
  - @n8io/baseline-logger@6.0.0

## 7.0.0

### Major Changes

- 781f1e7: Every problem body now carries RFC 9457's `type`, a URI reference: `about:blank` when the code only restates the status, otherwise `/problems/<kebab-code>`. `code` stays as an extension member. `HttpProblem` and its OpenAPI schema require `type`; the live stream's 429 and the rate limiters answer the same body, and the rate limiter returns the problem instead of throwing.

### Minor Changes

- bb5adfa: Replace home-grown shapes with open standards. Every 401 now carries a `WWW-Authenticate` challenge (RFC 9110 15.5.2), `Bearer error="invalid_token"` for a bad bearer token (RFC 6750). Logs use OpenTelemetry names (`http.route`, `http.response.status_code`), enforced by the new `log-field-semconv` lint rule. Redis reconnects wait a full-jitter exponential delay. The feature-flags domain name is a UUID, and the SDK builds its request URL with the URL API.

### Patch Changes

- 38b6376: Internal: type guards replace casts when reading a thrown error, a query string, a stored update and the browser's `EventSource`; no behavior changes.
- Updated dependencies [93e7ad4]
- Updated dependencies [b43cf6e]
  - @n8io/baseline-logger@5.0.1

## 6.1.1

### Patch Changes

- c0757b8: The README shows a request through the app's stages and how every refusal and failure answers as one problem body, with a diagram.
- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
  - @n8io/baseline-logger@5.0.0

## 6.1.0

### Minor Changes

- 7a53faf: `httpSecureHeadersCreate` takes `scriptSrc`, sources added to the CSP's `script-src` after `'self'` and the nonce, such as `'wasm-unsafe-eval'` for a page that compiles WebAssembly. Without it the policy is unchanged.

## 6.0.0

### Major Changes

- be8078d: `httpCsrf` is now `httpCsrfCreate({ origin })`: it checks `Origin` against the configured public origin (`https://app.example`, no path; a `TypeError` otherwise) and no longer reads the request's Host or `X-Forwarded-Proto`, which a client could set.
- be8078d: `httpRouterCreate` answers a QUERY route as a GET only when its route config sets `"x-query-get": true`; before, every flat QUERY also answered GET unless it set `"x-query-only": true`. The opt-out `x-query-only` is gone. Input in a URL lands in proxy logs and history, so a route that forgets the flag now stays QUERY only.

### Minor Changes

- c91b401: `httpSecureHeadersCreate` also sends `upgrade-insecure-requests` in the CSP, and a deny-all `Permissions-Policy` for the camera, microphone, geolocation, payment and USB.

### Patch Changes

- Updated dependencies [c91b401]
  - @n8io/baseline-logger@4.2.1

## 5.2.0

### Minor Changes

- 9553042: `httpRouterCreate` now also requires a PATCH to name its body's media type: a PATCH without a `Content-Type` answers 400 `ValidationFailed`, like a QUERY, and one with a type its route does not take answers 415. A merge patch (RFC 7396) may leave every field out, so without this a PATCH with no body would skip validation and change nothing.

## 5.1.0

### Minor Changes

- 3bdbda0: `httpRouterCreate` answers every QUERY route (RFC 10008: a safe, idempotent read whose input is a JSON body) as a GET too, with the body's fields in the query string (`?limit=2&archived=true&tag=a&tag=b`). The GET goes through the route's own body schema and handler: each value is read as its field's number or boolean, a list field takes its key once or repeated, and anything else fails with the same 400 the QUERY gives. Only the QUERY is in the OpenAPI document. A route stays QUERY only when its input is nested, or when it sets `"x-query-only": true` in `createRoute` because its input may hold personal data. A QUERY without a `Content-Type` now answers 400, and with one that is not JSON, 415.

## 5.0.0

### Major Changes

- e3e6a9d: Removes the deprecated `httpServerKeepAlive` export. Call `sharedKeepAlive` from `@n8io/baseline-shared` instead; it is the same function.

## 4.0.3

### Patch Changes

- 6dca90d: `httpServerKeepAlive` is deprecated. Call `sharedKeepAlive` from `@n8io/baseline-shared` instead; the export stays until the next major.
- Updated dependencies [18c2f4c]
- Updated dependencies [18c2f4c]
- Updated dependencies [6dca90d]
  - @n8io/baseline-shared@0.1.3
  - @n8io/baseline-logger@4.2.0

## 4.0.2

### Patch Changes

- 126f764: The package's logger is now built on its first use, not when the module loads, so a bad `LOG_LEVEL` no longer throws at import. The same `TypeError` is thrown by the first call that needs the logger.
- 6b596a6: The package's default logger now comes from `@n8io/baseline-logger`'s `loggerDefaultCreate`. Behaviour is unchanged: the logger is built on its first use, and a bad `LOG_LEVEL` throws the same `TypeError` there.
- Updated dependencies [8a03afb]
- Updated dependencies [b3a3a95]
- Updated dependencies [6b596a6]
- Updated dependencies [39c8e87]
  - @n8io/baseline-shared@0.1.2
  - @n8io/baseline-logger@4.1.0

## 4.0.1

### Patch Changes

- Updated dependencies [0202e13]
- Updated dependencies [f89d502]
  - @n8io/baseline-shared@0.1.1
  - @n8io/baseline-logger@4.0.0

## 4.0.0

### Major Changes

- 8745155: Tidy feature flags and secure headers.
  - http: remove the `httpSecureHeaders` constant. Use `httpSecureHeadersCreate()` (same headers, no extra origins).
  - feature-flags: drop the unused `@openfeature/core` peer and the `@n8io/baseline-telemetry` dependency (the evaluation log record now goes through `@opentelemetry/api`, an optional peer of the server adapter); add the `/launchdarkly/origins` entry so a server loads the CSP origins without the browser SDKs (`/launchdarkly/client` still re-exports it); throw a `TypeError` from both factories on an empty key or a `readyTimeoutMs` that is not a whole number of milliseconds from 1 to 2147483647 (0, negative and fractional values were accepted before, and now fail at boot); record evaluations under the instrumentation scope `@n8io/baseline-feature-flags` instead of `@n8io/baseline-telemetry`; export `FeatureFlagsFallbackOptions`, `FeatureFlagsOnFallback` and `FeatureFlagsLaunchDarklyClientVendorOptions`.
  - feature-flags, sdk, live, authn: add `sideEffects: false` so bundlers can tree-shake them.

### Minor Changes

- da3de3f: Add `httpErrorHandleCreate({ logger })`, so a test records the error log. `httpErrorHandle` is `httpErrorHandleCreate()`.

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

## 3.2.0

### Minor Changes

- c470b6a: `httpSecureHeadersCreate({ connectSrc? })` builds the secure headers middleware with extra origins in the CSP's `connect-src`, for a page whose own scripts call another origin. The policy now always names `connect-src 'self'`, which it used to take from `default-src`, so the header gains that directive. `httpSecureHeaders` is unchanged otherwise.

## 3.1.0

### Minor Changes

- 3e45f69: Exported types and functions take and return readonly arrays (errors, codes), so a caller's array is never edited and an array a Package returns cannot be. A mutable array a caller passes in still compiles; code that edits a returned array, or hands it to a function that wants `T[]`, copies it first.

### Patch Changes

- d5953b6: Doc comments on `httpErrorBodyCreate` and `httpRouterCreate` no longer name functions the Package does not export. README folds are tidied.
- Updated dependencies [d5953b6]
- Updated dependencies [f0993b4]
  - @n8io/baseline-logger@3.1.3

## 3.0.2

### Patch Changes

- d580a34: `httpErrorHandle` logs its 500 with a message ("Request failed; answered 500 InternalError"). Doc comments say "bounded context" and "business error" instead of "domain", every export has a JSDoc, internal helpers take the `http` prefix, the keep-alive values name their copy in health, and the README examples show their imports.
- 84c85e1: README and doc comment wording: examples show their imports, Exports rows name each export, and glossary words read as the glossary writes them.
- e7bc75a: Internal names and tests tidied; adds the `test:unit` script so root `pnpm test:unit` runs this Package's tests.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- Updated dependencies [e7bc75a]
- Updated dependencies [bfb7735]
- Updated dependencies [9a5b1a1]
  - @n8io/baseline-logger@3.1.2

## 3.0.1

### Patch Changes

- ccb666a: Rewrite the README: a bold promise, a Guarantees table, a short example, and the full reference folded below.
- Updated dependencies [df8b85a]
  - @n8io/baseline-logger@3.1.1

## 3.0.0

### Major Changes

- 64cd00e: Problem `code` is an extensible enum. `httpErrorResponsesCreate` now documents `code` as a string with `x-extensible-enum` listing its known values, so a route can answer a new error code on a status it already declares without oasdiff reporting `response-property-enum-value-added`. `types` also takes a `readonly` list (an `as const` array no longer fails with TS4104). The Template gains `pnpm api-check` (`scripts/api-check.ts`: oasdiff on `origin/main` against your working tree, the same command as CI's `oasdiff` job) and `docs/agents/api.md`, "Changing an API shape"; CI's `oasdiff` job now runs `pnpm api-check`.

  To upgrade a Project: every response's `code` changes from `enum` to `x-extensible-enum`, which oasdiff 1.35.0 reports as `response-property-became-not-enum` (an error) once per error response. `pnpm api-check` and CI's `oasdiff` job read the `main` document with the old closed list as the open one, so the upgrade PR passes without an ignore file; nothing to do. Apply the Template's `scripts/api-check.ts`, the `api-check` script in `package.json` and `docs/agents/api.md` if `pnpm template-upgrade` conflicts on them. Foo's routes are unchanged.

## 2.1.0

### Minor Changes

- 31cc578: Outlast the load balancer's idle timeout, and stop tracing idle polls.
  - http: `httpServerKeepAlive(server)` keeps idle connections open for 65 s (Node's default is 5 s) and gives headers 66 s. A load balancer with the usual 60 s idle timeout no longer reuses a connection the pod has closed, which the client saw as an occasional 502. Keep the balancer's idle timeout under 65 s.
  - app: `src/server.ts` calls `httpServerKeepAlive(server)` first in `serverServe`. A Project adds that line and its import on upgrade.
  - health: the probe server keeps idle connections for 65 s too, and `close()` now drops every open connection, so a half-sent probe cannot hold shutdown.
  - telemetry: pg and Redis spans are made only inside a trace (`requireParentSpan`). A query in a request, a Consumer or Schedule run or a use case keeps its span; a queue poll, boot or maintenance query makes none. Redis still makes one `redis-connect` span per connection it opens. pg's metrics follow its spans: `db.client.operation.duration` counts only queries inside a trace, and a pool's `db.client.connection.*` metrics start with its first query inside a trace.

## 2.0.1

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

### Minor Changes

- 6764931: `httpCsrf` wraps Hono's `csrf()` for cookie-authenticated routes: a form, multipart or text POST answers a 403 `Forbidden` problem unless `Sec-Fetch-Site` is `same-origin` or `Origin` is the server's public origin (https when `x-forwarded-proto` says so). The app runs it on every route except `/api/*`, which uses bearer tokens, so a cross-site post to a page action or to `/auth/sign-out` no longer relies on `SameSite=Lax` alone. A TLS-terminating proxy must set `x-forwarded-proto: https`.

## 1.2.0

### Minor Changes

- ca7afb0: `httpSecureHeaders` applies Hono's secure headers (HSTS, nosniff, Referrer-Policy and the rest) with an enforced Content-Security-Policy: `default-src 'self'`, `script-src 'self'` plus a per-request nonce, `object-src 'none'`, `base-uri 'self'` and `frame-ancestors 'none'`. The app uses it on every response and hands the nonce to React Router's server render, so every inline script carries it, in development too. Request bodies on `/api/*` are capped at 1 MB and a bigger one answers 413 `PayloadTooLarge`. The memory issuer's sign-in pages drop their inline styles, which the CSP blocks. Rate limiting stays at the load balancer or edge.
- daecd9a: The @n8io/baseline-* packages publish publicly to npmjs, so installs need no npm token. Projects drop the `@n8io:registry` line from `.npmrc`, and the image builds with no `packages_token` secret.
- acaff2a: Every problem+json body now carries `traceId`, the trace id of the request's active span, so a caller can report it and you can find the request's spans and logs (`trace_id`) by it. It is left out when nothing traces the request.

### Patch Changes

- 6e5f6e7: baseline is open source under the MIT license, and every package declares `"license": "MIT"`. The template is fetched over plain HTTPS, so `domain-create` and `template-upgrade` no longer need a `gh` login; `app-create` needs one only to create the project repo.
- 793ad13: Each package ships a README on npmjs: what it does, how to install it, its exports, an example, and the env vars and peers it needs.
- Updated dependencies [daecd9a]
- Updated dependencies [6e5f6e7]
- Updated dependencies [793ad13]
  - @n8io/baseline-logger@2.1.0

## 1.1.1

### Patch Changes

- Updated dependencies [b99f091]
  - @n8io/baseline-logger@2.0.0

## 1.1.0

### Minor Changes

- ef2b21c: `httpErrorResponses` now types each listed status, so a route whose responses all carry content can return its problem bodies, and only with those statuses. Adds the `HttpErrorResponses` type; a mistyped error type still fails type-checking.

## 1.0.0

### Major Changes

- 81a9ef4: First release of the twelve shared packages.

### Patch Changes

- Updated dependencies [81a9ef4]
  - @n8io/baseline-logger@1.0.0
