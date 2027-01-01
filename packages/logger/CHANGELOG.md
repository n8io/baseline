# @n8io/baseline-logger

## 6.3.0

### Minor Changes

- e8ffb4d: Error reports say which release, entry point and queue or Schedule failed, and name a thrown object by its class and code. The image build passes the commit as `APP_RELEASE`. If you build the image yourself, pass `--build-arg APP_RELEASE=<commit>`, and keep the `build-args` line in `image-publish.yml` and `deploy.yml`.

## 6.2.0

### Minor Changes

- ac61c05: An Error report says what failed instead of only "Error" (#1413). Its title is the class name and the message the error was logged with, which is fixed text, then the error's `code`; each cause shows its own code. The error's own message still never leaves the process. A Project gets the log message by handing it on, as `app@32.0.0:apps/app/src/error-tracking-open.ts` does in `loggerErrorListen`.

  `log-message-literal` is stricter: a log's message must be a string written in the call, or a choice between such strings. `error.message`, a template literal, a function's result or, beside fields, a variable is refused; put the value in the fields.

  The queue's warnings from pg-boss are now logged as "Queue warning; the queue keeps working", with pg-boss's own text in `queueWarning.message`. An alert that matched that text must match the field.

## 6.1.0

### Minor Changes

- c7a9029: A DOMException logs as `TimeoutError` or `AbortError` (also the `error.type` on spans), not `DOMException`. Fields ending in `cacheUrl`, `databaseUrl`, `migrateUrl`, `dsn` or `sshKey`, in any case or spelling such as `CACHE_URL`, are redacted. The README now says redaction stops at six levels and at a class's own `toJSON`.

### Patch Changes

- 6ddc72b: Fields named `jwt`, or ending in `accessKey`, `privateKey`, `signingKey`, `sessionKey`, `sessionId`, `signature`, `credential` or `credentials`, now log as `[Redacted]`.

## 6.0.0

### Major Changes

- 8b67c38: Redact credential keys whatever their case (`Authorization`, `Set-Cookie`, `sessionToken`, `webhook_secret`) at any depth up to six, and serialise an Error under any key (`error`, `cause`, ...) to the safe shape, never only under `err`.

## 5.0.1

### Patch Changes

- 93e7ad4: Internal cleanup with no behavior change: type casts replaced by narrowing, and the span cleanup processor split into smaller functions.
- b43cf6e: Three internals lose their type casts: `loggerTestRecord` swaps the method with `Reflect.set`, the Error report allowlist copies and trims the event, and `telemetryUseCasesTrace` fills a typed copy of the Use cases. No behavior change.

## 5.0.0

### Major Changes

- 890a574: Remove `loggerCreateFromConfig` and `LoggerConfig`: `loggerCreate({ level })` already takes the level and is the one way to make a logger.

### Patch Changes

- c0757b8: README: add an animated diagram of a log call and a redaction line to the example.

## 4.2.1

### Patch Changes

- c91b401: Redacts more secret field names (`secret`, `clientSecret`, `client_secret`, `api_key`, `x-api-key`, `dsn`, `connectionString`, `databaseUrl`) at the top level, one level down and in headers, as `[Redacted]`.

## 4.2.0

### Minor Changes

- 18c2f4c: Adds `@n8io/baseline-logger/testing` with `loggerTestRecord({ logger, method, callThrough? })`, which swaps one level of a logger for a recorder until the `using` block ends. Packages copied it for their own tests; they now share it.

## 4.1.0

### Minor Changes

- b3a3a95: Adds `loggerCreateFromConfig({ level })`, which builds a logger from an explicit config object and reads no environment. `loggerCreate` is unchanged for current callers: it still takes `LOG_LEVEL` when called, not at import.
- 39c8e87: Add `loggerDefaultCreate`, which builds a lazy, memoised default logger on first call.

### Patch Changes

- 6b596a6: Adds `loggerDefaultCreate()`, which returns a getter for one logger built by `loggerCreate` on its first call, not at import, and the same logger after. A Package makes one at module level so a bad `LOG_LEVEL` throws at first use, never at import.

## 4.0.0

### Major Changes

- f89d502: Replaces the module-level `logger` export with `loggerCreate({ level })`, which returns a logger and validates the level (default `LOG_LEVEL`, then `info`) when called. A bad `LOG_LEVEL` now fails at startup, where the caller calls `loggerCreate`, with a `TypeError` naming the valid levels; importing the Package never throws. The old `logger` export is removed, so this is breaking: replace `import { logger }` with a `loggerCreate()` call.

## 3.1.3

### Patch Changes

- d5953b6: The `LOG_LEVEL` message ends `found "<level>"`. README: the `/err-serialize` row starts with its entry.
- f0993b4: Read index-signature properties with bracket access, which the stricter noPropertyAccessFromIndexSignature compiler flag requires. No behavior change.

## 3.1.2

### Patch Changes

- e7bc75a: An invalid `LOG_LEVEL` throws `TypeError` naming the variable and the allowed levels, instead of pino's own message. Adds the `test:unit` script.
- bfb7735: logger follows the shared Package rules: every export has a doc comment, the body lives in `logger.ts`, and the README drops error-tracking's diagram and tells a Project how to test code that logs, with no spies.
- 9a5b1a1: Package metadata in one voice: every Package commits its own copy of the MIT `LICENSE` (the tarball already carried the root one), and its npm description is rewritten from its README in the glossary's words. `@n8io/baseline-live` drops its unused optional `redis` peer and `@n8io/baseline-authn` its unused optional `react` peer; neither imports them. The `client` entries of authn and live build with `platform: "neutral"`, as they run in browsers (the output is unchanged).

## 3.1.1

### Patch Changes

- df8b85a: Rewrite the README: a bold promise, a Guarantees table, a short example, an animated diagram, a testing note and the full reference folded below.

## 3.1.0

### Minor Changes

- 3348934: Add `@n8io/baseline-error-tracking`: Error reports sent to Sentry (through `@sentry/core`) with their class name, stack, cause chain, error code and trace id, never their message. `@n8io/baseline-logger` gains `loggerErrorListen`, which hears every error logged at error or fatal, so the Template reports HTTP 500s, failed jobs and crashes without changing a caller. The Template reads an optional `SENTRY_DSN` (without it, errors are only logged) and removes it all with `pnpm piece-remove error-tracking`.

## 3.0.0

### Major Changes

- d63058e: Public types no longer carry vendor types. `Authn` is opaque (its fields were internal), and `actorFromClaims` takes `AuthnClaims`, a plain `Record<string, unknown>`, in place of jose's `JWTPayload`. `logger` is typed as the package's own `Logger` (the level methods and `level`), not pino's: a call is `(fields, message?)` or `(message)`, with no `child`, no printf-style arguments and a read-only `level`. Only an `Authn` from `authnCreate` is accepted; a hand-built or cloned one throws.

## 2.1.0

### Minor Changes

- daecd9a: The @n8io/baseline-* packages publish publicly to npmjs, so installs need no npm token. Projects drop the `@n8io:registry` line from `.npmrc`, and the image builds with no `packages_token` secret.

### Patch Changes

- 6e5f6e7: baseline is open source under the MIT license, and every package declares `"license": "MIT"`. The template is fetched over plain HTTPS, so `domain-create` and `template-upgrade` no longer need a `gh` login; `app-create` needs one only to create the project repo.
- 793ad13: Each package ships a README on npmjs: what it does, how to install it, its exports, an example, and the env vars and peers it needs.

## 2.0.0

### Major Changes

- b99f091: Trim exports nobody imports and the dependencies nobody uses.
  - logger: the root no longer exports `LoggerErr`, `loggerErrSerialize`, `loggerRedactPaths` or `LoggerFields`. Import `loggerErrSerialize` from `@n8io/baseline-logger/err-serialize`.
  - authn: the root no longer exports `AuthnInvalidError`.
  - live: the root no longer exports the `LiveUpdate` type. `liveRedis` now takes the `RedisClient` type and time limit from `@n8io/baseline-cache`.
  - cache: `cacheRedisClientCreate` takes only `{ cacheUrl }`, and the root exports `cacheTimeLimit`.
  - postgres: drops its unused `zod` peer dependency.
  - app: drops the unused `lucide-react` dependency.

## 1.1.0

### Minor Changes

- b8aa31f: Adds the `@n8io/baseline-logger/err-serialize` subpath with `loggerErrSerialize` and `LoggerErr`. Importing it creates no logger and loads no pino, so a preload can serialize errors without loading pino before OpenTelemetry starts.

## 1.0.0

### Major Changes

- 81a9ef4: First release of the twelve shared packages.
