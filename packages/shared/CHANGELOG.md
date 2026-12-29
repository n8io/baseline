# @n8io/baseline-shared

## 1.3.0

### Minor Changes

- f76b921: `sharedOpenapiInputRead` takes the operation's `method`, and a GET, HEAD, OPTIONS or DELETE reads with no body (`json` false, `media` null, `schema` undefined). The new `sharedOpenapiBodyIsSent(method)` gives the same rule to any caller that needs it.
- 4361267: The CLI, the MCP and the Template now read an OpenAPI document with one reader, `sharedOpenapiOperationsRead`, `sharedOpenapiInputRead` and `sharedOpenapiRefFollow` in `@n8io/baseline-shared`, so they agree on an operation's parameters and body media. An operation's parameter replaces the path item's one with the same `in` and name, and the body's type is its JSON one, else its first.

  `McpTool.operation` now also carries `bodyMedia`, `bodyWhole` and `query`, so a tool call no longer reads the document again. Code that builds an `McpTool` adds the three fields. The Template drops `src/mcp-open-operation.ts`, and `mcpOpenCallRun` no longer takes `document`.

  The CLI now throws on a `$ref` that points outside the document, at nothing or in a cycle, where it used to read an empty schema, and no longer stops after 20 hops.

### Patch Changes

- 8aa967e: Breaker-open rejections are now a `BreakerOpenError` class, so logs and spans name them correctly.
- 32db5c2: `sharedUrlIsLoopback` treats a `.localhost` name, such as `app.localhost`, as loopback (RFC 6761). `sdkFetch` and `cliLoginRun` use this helper, so they now also send tokens or client secrets over http to `*.localhost` hosts.

## 1.2.0

### Minor Changes

- 0f94c87: Add `sharedHtmlEscape` (text and quoted attributes) and `sharedHtmlJsonEscape` (JSON for a `<script>` block: `<`, `>`, `&`, U+2028 and U+2029 escaped). A Project may call them.
- 8b67c38: Add `sharedPromiseIgnoreFailure({ promise, reason })`, which returns a promise that never rejects and takes a required `reason` that says why ignoring the failure is safe. It is the one way a Package drops a failure the `no-swallowed-catch` lint rule would otherwise ban.
- 8b67c38: Add `sharedUrlQueryRedact`, a tested query-string redactor with a list of sensitive parameters (token, code, key, secret, signature and the like), and make telemetry's cleanup use it.

## 1.1.2

### Patch Changes

- 67bc19e: Internal refactor with no behavior change: the login, fetch, breaker and shutdown code is split into small functions, and type casts are replaced with type guards.
- ef61a96: The test flag declarations of feature-flags and the breaker types of shared carry a doc comment that ships in the `.d.ts`. No behavior change; the `featureFlagsDefine` error message is built in one place and reads the same.

## 1.1.1

### Patch Changes

- c0828bb: Adds `sharedUrlPathCreate({ path, query })`, which returns a path with a query as one relative URL, built with the URL API and never by joining strings; it throws a `TypeError` for a `path` that names another host.

## 1.1.0

### Minor Changes

- c91b401: `sdkFetch` refuses to send a token over http except to loopback and does not follow redirects on a call with a token; the CLI warns when `--token` is used and points to `<NAME>_TOKEN` or `login`.
- c91b401: `sharedKeepAlive` also sets the server's `requestTimeout` to 30 s (Node's default is 300 s), so a client that sends a request too slowly gets a 408; a response that streams is not cut by it. The server it takes now needs a `requestTimeout` field.

## 1.0.0

### Major Changes

- 881eaa6: A store call that times out is now aborted: the client rejects it and drops it if it is not yet sent (one already sent still runs on the server, its reply discarded). `sharedTimeLimit` takes `work` as a function of an `AbortSignal` and aborts the signal with the `TimeoutError`. The Redis cache store and the Redis live hub send each command through `withAbortSignal`, so their Redis clients need that method (a node-redis client has it), and `RedisConnection` now has it too.

## 0.2.0

### Minor Changes

- ad714ec: Add `sharedBreakerCreate`, a consecutive-failure circuit breaker (closed, open for a cool-down, one half-open probe) with an injectable clock, for optional dependencies that an outage would make slow.

## 0.1.3

### Patch Changes

- 18c2f4c: Adds the helpers `sharedWarnThrottle` (a warning at most once per interval, with the count it swallowed), `sharedLazy` (a value made on first use) and `sharedConnectionSchemeAssert` (a connection string's scheme check for any list of schemes). `sharedConnectionUrlAssert` now calls the last one, throws the same `TypeError` as before, and now accepts `POSTGRES://` in any case, as URI schemes are case-insensitive.
- 6dca90d: The README and description now say a Project may call `sharedKeepAlive`, which replaces the deprecated `httpServerKeepAlive`.

## 0.1.2

### Patch Changes

- 8a03afb: Adds `sharedVendorKeyRefused({ allowed, vendor })`, the one check that a `vendor` object holds only the keys a Package allows. It returns the first refused key, so each caller keeps its own error message and names no vendor.

## 0.1.1

### Patch Changes

- 0202e13: `sharedTimeRace` and `sharedTimeLimit` now wait the full duration for a delay over 2147483647 ms (they fired after about 1 ms), and `sharedTimeTimer` is new. Shutdown clears its default timers when a run ends. `queueMigrate` still waits as long as pg-boss's index builds take; a new optional `indexesDeadlineMs` makes it throw after that many ms, and sets no limit by default. `analyticsLoggerCreate` takes a `logger` option.

## 0.1.0

### Minor Changes

- 64b75db: Share the helpers the Packages each wrote their own copy of, through the new `@n8io/baseline-shared`.
  - shared: new Package with the timeout race (`sharedTimeLimit`, `sharedTimeRace`), the integer option check (`sharedIntegerAssert`), the 2147483647 timer limit, the server keep-alive timeouts and the Postgres connection checks. It has no dependencies and is for the Packages, not for a Project.
  - redis, cache, live, feature-flags: use the one timeout race instead of six hand-written ones.
  - cache, feature-flags, health, queue, postgres, shutdown, sdk: option errors now come from one formatter, so a bad number reads `<function>: <option> must be a whole number from 1 to N, found X` (or `, N or more`); the same inputs still throw a `TypeError`.
  - health, http: one owner for the 65 s keep-alive; `httpServerKeepAlive` is unchanged.
  - queue, postgres: one copy of the Postgres URL and TLS checks.
  - sdk: ky does the waiting on `Retry-After` and rate-limit headers; the hand-written backoff and header parsing are gone. A wait that runs past `totalTimeoutMs` now ends in the `TimeoutError` instead of resolving the 429 or 503 at once.
