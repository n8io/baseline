# @n8io/baseline-authn

## 10.3.1

### Patch Changes

- 0b708fc: A sign-in after a sign-out works again on a provider that refuses `prompt=select_account`, such as Clerk: the callback asks for `prompt=login` instead, and for no prompt when that is refused too. An app that set `authorizeParams: { prompt: "" }` to get around it can drop that (#1310).

## 10.3.0

### Minor Changes

- 5cb8123: A sign-out at a provider without an `end_session_endpoint`, such as Google, no longer looks broken (#1261): the next sign-in asks which account to use (`prompt=select_account`) instead of signing the same person in unasked. `authnCreate` warns about such a provider at startup when it has a `logger`.

## 10.2.0

### Minor Changes

- 887d2bd: `authnCreate` takes an optional `actorLookup`, one function that turns the provider's Actor into the app's own, such as a user id and roles from its own table. It gets the issuer, the claims and the mapped Actor; `{ refused: reason }` turns the person away, and a throw is an outage. `authnTestBearerCreate` takes it too. In the Template, `server.ts` holds the sign-in options once and the MCP reuses them, so a person is the same Actor on pages, the API and the MCP (#1215).
- aac175d: A person the app's `actorLookup` turns away gets the app's own answer: `authnServerRoutesCreate` takes `refusedRespond(c, { reason, returnTo })`, and shows the sign-in failed page (403) without it. The sign-in leaves no cookies. The API answers 403 `AuthnRefused` and the MCP 403 `access_denied`, because signing in again would not help (#1215).

## 10.1.0

### Minor Changes

- e857cc2: `AuthnState` now carries `audience`, so an adapter can check that an `Authn` was made for the audience it expects.

## 10.0.2

### Patch Changes

- 05ac1d5: Internal cleanup with no behavior change: fewer type casts, and token verification, the cookie middleware and the test OIDC provider split into smaller functions.
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-shared@1.1.2

## 10.0.1

### Patch Changes

- aebe4a0: Updates dependencies to their latest minor and patch releases.

## 10.0.0

### Major Changes

- 890a574: The root now holds only what a Project calls: `Actor`, `Authn`, `AuthnClaims`, `AuthnOptions`, `AuthnMemoryUser`, `AuthnMemoryClient`, `authnCreate`, `authnMemoryTokenFetch` and `authnMemoryAuthorizationCreate` with their types. What authn-server and authn-client build on moves to `@n8io/baseline-authn/adapter`: `authnState`, `AuthnState`, the issuer, sign-in, token and verify types, the cookie helpers (`authnCookieKey`, `authnCookieSeal`, `authnCookieOpen`, `authnCookieNames`, `authnCookieSettings`), `AuthnRequiredError`, `AuthnInvalidError`, `authnRequestUrl*`, `authnReturnToSafe` and `authnTokenExpiresAt`. No aliases.

## 9.0.1

### Patch Changes

- c0828bb: Build every URL with the native URL API instead of joining strings, so the sign-in redirects, the OpenPanel track URL, the memory token call and the CLI login messages come out as before. Two visible changes: a query built for a sign-in redirect encodes a space as `+` (it was `%20`; both decode the same), and `sdkFetch`'s refusal reads `refusing to send a token to http://host, which is not https` (was `...host: it is not https`). `@n8io/baseline-authn-server` and `@n8io/baseline-authn-client` now depend on `@n8io/baseline-shared`.
- Updated dependencies [c0828bb]
  - @n8io/baseline-shared@1.1.1

## 9.0.0

### Major Changes

- be8078d: `authnCreate` takes a required `origin`, the Server's public origin (`https://app.example`, no path; a `TypeError` otherwise). Sign-in redirect and post-logout URIs are built on it, and `authnRequestUrlPublic(origin, path)` takes it in place of the request: a client's Host or `X-Forwarded-Proto` can no longer change them.

### Minor Changes

- c91b401: OIDC access tokens are now verified against an algorithm allow-list (`RS256`, `PS256`, `ES256`, `EdDSA`, overridable with `accessTokenAlgorithms`), with 5 seconds of clock tolerance, and an optional `accessTokenType` (such as `"at+jwt"`) checks the `typ` header so an ID token cannot pass as an access token.

### Patch Changes

- Updated dependencies [c91b401]
- Updated dependencies [c91b401]
  - @n8io/baseline-shared@1.1.0

## 8.1.1

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0

## 8.1.0

### Minor Changes

- 93e02bd: Verify tokens against the last good JWKS when a refetch fails. After jose's 10-minute key cache expired, an IdP blip made every signed-in request a 500; now the last good keys serve for up to 24 hours, the IdP is retried every 30 s, and the fallback logs once per window. A cold cache or an unknown `kid` during the outage still fails as before. New optional `logger` option on `authnCreate` (without it the fallback is silent).

### Patch Changes

- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0

## 8.0.0

### Major Changes

- 045c1ef: authn is split by job (#654): this Package keeps the core (OIDC, JWT, cookie encryption, the memory issuer and its clients), the Hono routes and middleware move to the new `@n8io/baseline-authn-server`, and the React Router helpers to the new `@n8io/baseline-authn-client`. It has no peer dependencies any more: no `hono`, `react-router` or `@opentelemetry/api`.

  Migration: `pnpm add @n8io/baseline-authn-server` (and `@n8io/baseline-authn-client` for a UI), then change the imports.

  | Before (`@n8io/baseline-authn`)                                                                              | After                                                                                                                                        |
  | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
  | `authnMiddlewareCreate`, `AuthnMiddlewareOptions`                                                            | `authnServerMiddlewareCreate`, `AuthnServerMiddlewareOptions` from `@n8io/baseline-authn-server`                                             |
  | `authnRoutesCreate`                                                                                          | `authnServerRoutesCreate` from `@n8io/baseline-authn-server`                                                                                 |
  | `authnActorRequire`                                                                                          | `authnServerActorRequire` from `@n8io/baseline-authn-server`                                                                                 |
  | `/react-router`: `actorContext`, `authnExpiresAtContext`                                                     | the same names from `@n8io/baseline-authn-client`                                                                                            |
  | `/react-router`: `authnPageActorRequire`                                                                     | `authnClientPageActorRequire` from `@n8io/baseline-authn-client`                                                                             |
  | `/client`: `authnRefreshClientMiddleware`, `authnRefreshClientMiddlewareCreate`, `AuthnRefreshClientOptions` | `authnClientRefreshMiddleware`, `authnClientRefreshMiddlewareCreate`, `AuthnClientRefreshOptions` from `@n8io/baseline-authn-client/browser` |

  The `/react-router` and `/client` subpaths are gone. Unchanged: `authnCreate` and its options, `Actor`, the errors, `authnMemoryTokenFetch`, `authnMemoryAuthorizationCreate`, and everything on `/testing`. `c.var.actor` and `c.var.authnExpiresAt` are typed once `@n8io/baseline-authn-server` is imported.

  New, for authn adapters such as the two above (a Project calls none of it): `authnState` and the issuer, token and verify types, `authnCookieNames`, `authnCookieSettings`, `authnCookieKey`, `authnCookieSeal`, `authnCookieOpen`, `authnTokenExpiresAt`, `authnReturnToSafe` and the `authnRequestUrl*` helpers. None names a vendor type: `AuthnOidcIssuer` offers `signInStart`, `signInFinish`, `tokensRefresh`, `refreshTokenRevoke` and `signOutUrl` in place of the openid-client configuration. `authnTestTokenCreate` takes an optional `expiresInSeconds` for a token that has already lapsed.

## 7.2.2

### Patch Changes

- 126f764: The package's logger is now built on its first use, not when the module loads, so a bad `LOG_LEVEL` no longer throws at import. The same `TypeError` is thrown by the first call that needs the logger.
- 6b596a6: The package's default logger now comes from `@n8io/baseline-logger`'s `loggerDefaultCreate`. Behaviour is unchanged: the logger is built on its first use, and a bad `LOG_LEVEL` throws the same `TypeError` there.
- Updated dependencies [b3a3a95]
- Updated dependencies [6b596a6]
- Updated dependencies [39c8e87]
  - @n8io/baseline-logger@4.1.0

## 7.2.1

### Patch Changes

- Updated dependencies [f89d502]
  - @n8io/baseline-logger@4.0.0

## 7.2.0

### Minor Changes

- da3de3f: Add optional `fetch` and `now` options to `authnMemoryTokenFetch` and `authnMemoryAuthorizationCreate`, a `fetch` option to `authnTestSignIn` and `AuthnOptions`, and `authnRefreshClientMiddlewareCreate`, so tests pass a fetch function or a clock instead of stubbing globals. Defaults are unchanged.

### Patch Changes

- 8745155: Tidy feature flags and secure headers.
  - http: remove the `httpSecureHeaders` constant. Use `httpSecureHeadersCreate()` (same headers, no extra origins).
  - feature-flags: drop the unused `@openfeature/core` peer and the `@n8io/baseline-telemetry` dependency (the evaluation log record now goes through `@opentelemetry/api`, an optional peer of the server adapter); add the `/launchdarkly/origins` entry so a server loads the CSP origins without the browser SDKs (`/launchdarkly/client` still re-exports it); throw a `TypeError` from both factories on an empty key or a `readyTimeoutMs` that is not a whole number of milliseconds from 1 to 2147483647 (0, negative and fractional values were accepted before, and now fail at boot); record evaluations under the instrumentation scope `@n8io/baseline-feature-flags` instead of `@n8io/baseline-telemetry`; export `FeatureFlagsFallbackOptions`, `FeatureFlagsOnFallback` and `FeatureFlagsLaunchDarklyClientVendorOptions`.
  - feature-flags, sdk, live, authn: add `sideEffects: false` so bundlers can tree-shake them.

## 7.1.0

### Minor Changes

- d5953b6: authnCreate refuses an unknown `audienceClaim` and authnMiddlewareCreate an unknown `source` with a `TypeError` at the call (`authnCreate: audienceClaim must be "aud" or "client_id", found "x"`), where they used to fall back to `aud` and the cookie middleware. authnTestSignIn errors start `authnTestSignIn: `, and the `renewMs` message ends `found X`. The README Exports table is in entry order.
- 3e45f69: Exported types and functions take and return readonly arrays (scopes, users, clients, memoryUsers, memoryClients, algorithms), so a caller's array is never edited and an array a Package returns cannot be. A mutable array a caller passes in still compiles; code that edits a returned array, or hands it to a function that wants `T[]`, copies it first.

### Patch Changes

- 1dd4cd8: The client's token refresh reads the refresh response without a type cast: a body that is not an object with a numeric `expiresAt` is ignored.
- f0993b4: Read index-signature properties with bracket access, which the stricter noPropertyAccessFromIndexSignature compiler flag requires. No behavior change.
- Updated dependencies [d5953b6]
- Updated dependencies [f0993b4]
  - @n8io/baseline-logger@3.1.3

## 7.0.0

### Major Changes

- 774b1b8: authn follows the shared Package rules. Breaking:
  - `authnMemoryTokenCreate` leaves the main entry: import `authnTestTokenCreate` from `@n8io/baseline-authn/testing` instead (same `{ actor, authn }`), from test files only.
  - `authnMemoryTokenFetch`, `authnMemoryAuthorizationCreate` and `authnTestSignIn` take the app's origin as `baseUrl` instead of `url` (a path or trailing slash on it is ignored).
  - `authnMemoryAuthorizationCreate` takes `renewMs` (milliseconds, default 60,000) instead of `renewSeconds`, and throws a `TypeError` instead of a `RangeError` for a bad value.
  - `AuthnMemoryToken.expiresAt` is epoch ms (a number) like every other `expiresAt`, not a `Date`.
  - `authnExpiryContext` from `@n8io/baseline-authn/react-router` is now `authnExpiresAtContext`.

  Not breaking: `AuthnInvalidError` is exported; `authorizeParams`, `audienceClaim` and `memoryIssuerAllowed` accept `null` as unset; every public export has a doc comment, the README and `authnRoutesCreate` say the routes must be mounted at `/auth`, and the two provider warnings carry a message.

### Minor Changes

- e7bc75a: Export the options types `AuthnMemoryAuthorizationOptions`, `AuthnMemoryTokenFetchOptions`, `AuthnMiddlewareOptions`, and from `/testing` `AuthnTestBearerOptions`, `AuthnTestSignInOptions`, `AuthnTestTokenOptions`. A handle that did not come from `authnCreate` now throws `<function>: authn must come from authnCreate`. Adds the `test:unit` script.

### Patch Changes

- 59c2be8: Internal: the sign-in pages live in `authn-sign-in-page.ts` (`authnSignInPageMemoryForm`, `authnSignInPageFailed`). No export changes.
- 84c85e1: README and doc comment wording: examples show their imports, Exports rows name each export, and glossary words read as the glossary writes them.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).
- Updated dependencies [e7bc75a]
- Updated dependencies [bfb7735]
- Updated dependencies [9a5b1a1]
  - @n8io/baseline-logger@3.1.2

## 6.1.1

### Patch Changes

- ccb666a: Rewrite the README: a bold promise, an animated diagram where it explains a mechanism, a Guarantees table, a short example, and the full reference folded below.
- Updated dependencies [df8b85a]
  - @n8io/baseline-logger@3.1.1

## 6.1.0

### Minor Changes

- e3df762: `authnMemoryAuthorizationCreate({ clientId, url })` returns a function that gives a script the current `Authorization` value of a memory machine client and fetches a new token before the held one expires (15 minutes), so a script that runs longer stops failing with 401s. Callers share one fetch; `{ renew: true }` refetches after a 401. `authnMemoryTokenFetch` stays for a script that ends sooner.

  To upgrade a Project: run `pnpm template-upgrade`; it takes `docs/agents/scripts.md` and `docs/agents/authn.md`.

## 6.0.0

### Major Changes

- db36be7: The memory issuer (`memory://`) now models your app's roles and machine clients, and its tokens work at every Server that shares `AUTHN_SECRET`.
  - `memoryUsers: { id, name, scopes }[]` replaces `memoryAdminScopes`. The sign-in page offers one button per entry; without it, one `dev-user` without scopes.
  - `memoryClients: { id, scopes }[]` and `POST /auth/token`, the client-credentials grant (memory issuer only; 404 with an OIDC provider). A requested `scope` must be a subset of the client's (else 400 `invalid_scope`).
  - `authnMemoryTokenFetch({ url, clientId, scopes })` in the main entry fetches a machine token from a served app, for scripts and dev tools, so they no longer import `/testing`.
  - The memory issuer signs HS256 with a key derived from `secret` instead of a fresh ES256 key per process, so a token signed at one pod verifies at the next. A refresh re-reads the user's `memoryUsers` entry, so a changed scope list takes effect at the next refresh and a removed user is signed out.
  - `/testing`: `authnTestSignIn({ who })` takes a `memoryUsers` id (`"dev-admin"`, not `"admin"`), and the new `authnTestBearerCreate({ actorFromClaims })` gives a route test an `Authn` and `tokenFor(actor)`.

  To upgrade a Project: in `src/server.ts` replace `memoryAdminScopes: [...]` with `memoryUsers: [{ id: "dev-user", name: "Dev user", scopes: [] }, { id: "dev-admin", name: "Dev admin", scopes: [...] }]`, keeping your scope list and the `// domain-create: scopes` marker inside the Dev admin's `scopes`, and add any role or machine client you need. In `src/authn.ts` omit `"memoryUsers"` instead of `"memoryAdminScopes"`. Every `who: "admin"` or `who: "user"` posted to `/auth/sign-in` or passed to `authnTestSignIn` becomes `"dev-admin"` or `"dev-user"`; `integrationSignIn(url, who)` keeps taking `"admin"` or `"user"`. A script that calls a running app lists its client in `memoryClients` and gets its token with `authnMemoryTokenFetch`.

## 5.0.1

### Patch Changes

- bcdb0ce: A function with three or more inputs takes one typed input object, and Biome's `useMaxParams` (max 2) now fails on a third parameter in the packages and the Template. A callback whose shape a library fixes (pino's `logMethod`, the Pulsar client's log, `String.replace`, the `DrizzleQueryError` constructor in a logger test) carries a `biome-ignore` naming that library.

  Breaking changes in the packages, with the new call:
  - `@n8io/baseline-cache`: `CacheStore.set({ json, key, ttlMs })`. A Project's own `CacheStore` changes its `set` the same way. `Cache<T>.set(id, value)` is unchanged.
  - `@n8io/baseline-live/client`: `useLiveUpdates({ channel, id, pathPrefix? })`.
  - `@n8io/baseline-postgres`: `postgresTransactionRun({ pgPool, timeoutMs?, work })`, where a `null` or missing `timeoutMs` means 5 s.
  - `@n8io/baseline-queue`: `queueConsumerCreate({ eventName, queueName, run, schema })`, `queueScheduleCreate({ cron, name, run })`, `queueSchedulesRegister({ env, queue, schedules })` and `queueJobRun({ job, queueName, work })`.

  `@n8io/baseline-authn` and `@n8io/baseline-pulsar` change only inside.

  In the Template, `useLiveUpdates`, `queueScheduleCreate`, `queueSchedulesRegister` and the test helpers move to the object form. A Use case that a Consumer calls takes the `inbox` in its input, `u.invoiceCreate(actor, { amountCents, customerId, inbox })`, so a Use case keeps two parameters. To upgrade a Project: change each call above, including every Domain's `api/<domain>-schedule.ts` (`queueScheduleCreate`), `src/worker.ts` (`queueSchedulesRegister`), each `ui/routes/<domain>-detail.tsx` (`useLiveUpdates`), each `spi/<domain>-transaction.postgres.ts` (`postgresTransactionRun`) and each Consumer and the Use case it calls. Each Domain's tests copied from foo change too: `spi/<domain>-transaction.postgres.test.ts` (`queueConsumerCreate`), `test/integration/<domain>-worker-shutdown.test.ts` (`productionServerWaitFor`), and the local helpers in `api/<domain>-routes.test.ts`, `ui/routes/<domain>-detail.test.ts` and `use-cases/<domain>-stale-archive.test.ts`; then run `pnpm check`, which names any function left with three parameters.

## 5.0.0

### Major Changes

- d75cd90: `@n8io/baseline-authn/testing` is new: `authnTestSignIn({ url, who, secret })` signs in at a served app through the memory issuer's form and returns `authorization`, `cookie`, `token` and `accessCookie`. It opens the access cookie with the package's own cookie code. Import it from test files only. The README has a Testing section.

  `authnMemoryTokenCreate` takes one options object: `authnMemoryTokenCreate({ authn, actor })`. A call that passes `authn` and the Actor as two arguments no longer compiles.

  In the Template, `test/integration/integration-sign-in.ts` calls `authnTestSignIn` and holds no cryptography of its own; `integrationSignIn(url, who)` and `SignedIn` are unchanged, so tests that call it do not change. `src/server-wiring.test.ts` passes `{ actor, authn }`. When you upgrade, take the new `integration-sign-in.ts` whole, and change every `authnMemoryTokenCreate(authn, actor)` in your own tests to `authnMemoryTokenCreate({ actor, authn })`.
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

## 4.0.0

### Major Changes

- d63058e: Public types no longer carry vendor types. `Authn` is opaque (its fields were internal), and `actorFromClaims` takes `AuthnClaims`, a plain `Record<string, unknown>`, in place of jose's `JWTPayload`. `logger` is typed as the package's own `Logger` (the level methods and `level`), not pino's: a call is `(fields, message?)` or `(message)`, with no `child`, no printf-style arguments and a read-only `level`. Only an `Authn` from `authnCreate` is accepted; a hand-built or cloned one throws.

### Patch Changes

- Updated dependencies [d63058e]
  - @n8io/baseline-logger@3.0.0

## 3.0.0

### Major Changes

- 8903db0: The main entry no longer imports React Router, so an API or Worker can verify tokens without installing `react` or `react-router`, which are now optional peers.
  - `actorContext` and `authnExpiryContext` move to the new `@n8io/baseline-authn/react-router` subpath.
  - `authnActorRequire` takes only a Hono `Context`. For a loader or action, import `authnPageActorRequire(args)` from `@n8io/baseline-authn/react-router`; it throws the same redirect to sign-in.
  - `authnCreate` refuses `issuerUrl: "memory://"` unless you pass `memoryIssuerAllowed: true`. Pass it only in development and test.
- 1cc11af: Exports follow the full naming rule: factories end in `Create`, predicates end in `Is`, `Has` or `Can`, and every export starts with its package's name. No old names remain as aliases. Rename these imports:
  - authn: `authnRoutes` → `authnRoutesCreate`, `authnMiddleware` → `authnMiddlewareCreate`.
  - http: `httpErrorResponses` → `httpErrorResponsesCreate`, `httpErrorBody` → `httpErrorBodyCreate`, `httpProblemSchema` → `httpProblemSchemaCreate`.
  - id: `idSchema` → `idSchemaCreate`.
  - postgres: `postgresIdColumn` → `postgresIdColumnCreate`, `postgresTransaction` → `postgresTransactionRun`, `postgresUniqueViolation` → `postgresUniqueViolationIs`.
  - queue: `consumerCreate` → `queueConsumerCreate`, `consumersStart` → `queueConsumersStart`, `consumersSubscribe` → `queueConsumersSubscribe`, `scheduleCreate` → `queueScheduleCreate`, `schedulesRegister` → `queueSchedulesRegister`.
  - shutdown: `shutdownHandle` → `shutdownHandleCreate`.

## 2.1.0

### Minor Changes

- daecd9a: The @n8io/baseline-* packages publish publicly to npmjs, so installs need no npm token. Projects drop the `@n8io:registry` line from `.npmrc`, and the image builds with no `packages_token` secret.

### Patch Changes

- ca7afb0: `httpSecureHeaders` applies Hono's secure headers (HSTS, nosniff, Referrer-Policy and the rest) with an enforced Content-Security-Policy: `default-src 'self'`, `script-src 'self'` plus a per-request nonce, `object-src 'none'`, `base-uri 'self'` and `frame-ancestors 'none'`. The app uses it on every response and hands the nonce to React Router's server render, so every inline script carries it, in development too. Request bodies on `/api/*` are capped at 1 MB and a bigger one answers 413 `PayloadTooLarge`. The memory issuer's sign-in pages drop their inline styles, which the CSP blocks. Rate limiting stays at the load balancer or edge.
- 6e5f6e7: baseline is open source under the MIT license, and every package declares `"license": "MIT"`. The template is fetched over plain HTTPS, so `domain-create` and `template-upgrade` no longer need a `gh` login; `app-create` needs one only to create the project repo.
- 793ad13: Each package ships a README on npmjs: what it does, how to install it, its exports, an example, and the env vars and peers it needs.
- Updated dependencies [daecd9a]
- Updated dependencies [6e5f6e7]
- Updated dependencies [793ad13]
  - @n8io/baseline-logger@2.1.0

## 2.0.0

### Major Changes

- b99f091: Trim exports nobody imports and the dependencies nobody uses.
  - logger: the root no longer exports `LoggerErr`, `loggerErrSerialize`, `loggerRedactPaths` or `LoggerFields`. Import `loggerErrSerialize` from `@n8io/baseline-logger/err-serialize`.
  - authn: the root no longer exports `AuthnInvalidError`.
  - live: the root no longer exports the `LiveUpdate` type. `liveRedis` now takes the `RedisClient` type and time limit from `@n8io/baseline-cache`.
  - cache: `cacheRedisClientCreate` takes only `{ cacheUrl }`, and the root exports `cacheTimeLimit`.
  - postgres: drops its unused `zod` peer dependency.
  - app: drops the unused `lucide-react` dependency.

### Patch Changes

- Updated dependencies [b99f091]
  - @n8io/baseline-logger@2.0.0

## 1.0.0

### Major Changes

- 81a9ef4: First release of the twelve shared packages.

### Patch Changes

- Updated dependencies [81a9ef4]
  - @n8io/baseline-logger@1.0.0
