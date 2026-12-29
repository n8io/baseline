# @n8io/baseline-shared

**The small helpers the other Baseline Packages share**, so each is written once: a timeout race, an integer option check, the server keep-alive timeouts, the Postgres connection checks, HTML escaping and the OpenAPI reader. It is for the Packages, with exceptions a Project calls too: `sharedKeepAlive`, the server keep-alive timeouts; `sharedHtmlEscape` and `sharedHtmlJsonEscape`, the one way to put text or JSON into a page; `sharedUrlPathCreate`, for a path and its query; and `sharedOpenapiBodyIsSent`, whether a method sends a body.

```sh
pnpm add @n8io/baseline-shared
```

## Guarantees

| You get                       | How                                                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **One timeout race**          | `sharedTimeLimit` rejects with a `TimeoutError`; `sharedTimeRace` resolves a value instead. Both clear their timer when the work wins. |
| **One option error**          | `sharedIntegerAssert` throws a `TypeError` that names the function, the option and the value found.                                    |
| **No secrets in errors**      | The connection checks name the scheme or the option, never the URL, which may hold a password.                                         |
| **Runs in Node and browsers** | No `node:` import and no dependencies.                                                                                                 |

## Example

```ts
import { sharedTimeLimit } from "@n8io/baseline-shared";

await sharedTimeLimit({
	message: "Redis did not answer within 1000 ms",
	ms: 1000,
	work: (signal) => redisClient.withAbortSignal(signal).get("key"),
});
```

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                 | Does                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sharedTimeLimit({ message, ms, work })`                                                               | Runs `work(signal)`; settles like it, or aborts `signal` and rejects with a `TimeoutError` once `ms` passes first.                                                                                                                                                                                                         |
| `sharedTimeRace({ ms, value, work })`                                                                  | Settles like `work`, or resolves `value` once `ms` passes first, however long `ms` is.                                                                                                                                                                                                                                     |
| `sharedTimeTimer({ ms, value, ref? })`, `SharedTimeTimer`                                              | Resolves `value` after `ms`, however long: a wait over the cap runs as several timers. `clear()` stops it. `unref`ed unless `ref` is true.                                                                                                                                                                                 |
| `sharedTimerMaxMs`                                                                                     | 2147483647, the longest wait a timer takes.                                                                                                                                                                                                                                                                                |
| `sharedIntegerAssert({ caller, max, min, name, value })`                                               | Throws a `TypeError` unless `value` is a whole number from `min` to `max`.                                                                                                                                                                                                                                                 |
| `sharedKeepAlive(server)`                                                                              | Sets a server's keep-alive timeout to 65 s and its headers timeout above it.                                                                                                                                                                                                                                               |
| `sharedConnectionUrlAssert(databaseUrl, caller)`                                                       | Throws unless the URL starts with `postgres://` or `postgresql://`.                                                                                                                                                                                                                                                        |
| `sharedConnectionSslAssert({ caller, databaseUrl, vendor })`                                           | Throws on `vendor.ssl` beside an `ssl*` URL parameter, or on a URL that does not parse.                                                                                                                                                                                                                                    |
| `sharedConnectionSchemeAssert({ caller, name, schemes, value })`                                       | Throws unless `value` starts with `<scheme>://` for one of `schemes`; names the scheme found, never the value.                                                                                                                                                                                                             |
| `sharedVendorKeyRefused({ allowed, vendor })`                                                          | Returns the first key of `vendor` that `allowed` does not list, or undefined when all are listed. The caller words the error.                                                                                                                                                                                              |
| `sharedWarnThrottle({ intervalMs, now })`                                                              | Returns a function that runs a warning at most once per `intervalMs` and hands it how many calls were swallowed since the last one.                                                                                                                                                                                        |
| `sharedBreakerCreate({ coolDownMs?, failureThreshold?, now? })`, `SharedBreaker`, `SharedBreakerState` | Returns `{ run, state }`: after 5 failures in a row (default) `run` skips the work for 5 s and rejects with a `BreakerOpenError`, then lets one probe through. `state()` is `closed`, `open` or `half-open`.                                                                                                               |
| `sharedHtmlEscape(text)`, `sharedHtmlJsonEscape(value)`                                                | Escapes text for HTML (`&`, `<`, `>`, `"`, `'`), and serializes JSON for a `<script>` block with `<`, `>`, `&`, U+2028 and U+2029 as `\uXXXX`.                                                                                                                                                                             |
| `sharedLazy(create)`                                                                                   | Returns a function that runs `create` on its first call and returns that value ever after.                                                                                                                                                                                                                                 |
| `sharedOpenapiInputRead({ caller, document, method, operation, pathItem })`                            | Returns an operation's `parameters` (path item and operation merged, the operation's winning on `in` and name) and `body`: the JSON type, else the first, with its schema. Throws a `TypeError` on a remote, dangling or cyclic `$ref`. A GET, HEAD, OPTIONS or DELETE reads with no body (see `sharedOpenapiBodyIsSent`). |
| `sharedOpenapiBodyIsSent(method)`                                                                      | Returns whether a request with this HTTP method (case-insensitive) sends the operation's request body: false for GET, HEAD, OPTIONS and DELETE.                                                                                                                                                                            |
| `sharedOpenapiOperationsRead({ caller, document })`                                                    | Returns every operation as `{ method, path, operation, pathItem }`, following a path item's `$ref`. Throws a `TypeError` on a remote, dangling or cyclic `$ref`.                                                                                                                                                           |
| `sharedOpenapiRefFollow({ caller, document, node, seen? })`                                            | Follows a local `$ref` chain to `{ node, seen }`; throws a `TypeError` on a remote, dangling or cyclic reference.                                                                                                                                                                                                          |
| `sharedPromiseIgnoreFailure({ promise, reason })`                                                      | Returns a promise that never rejects: the value, or `undefined` when `promise` failed. `reason` is required and says why ignoring is safe; an empty one throws a `TypeError`.                                                                                                                                              |
| `sharedUrlIsLoopback(url)`                                                                             | Returns true when the URL's host is `localhost`, a `.localhost` name, an address in `127.0.0.0/8` or `::1`; false for any other host or a URL that does not parse.                                                                                                                                                         |
| `sharedUrlPathCreate({ path, query? })`                                                                | Returns `path` with `query` (anything `URLSearchParams` takes) as one relative URL (`/foos?cursor=a%2Fb`), built with the URL API, never by joining strings. Throws a `TypeError` for a `path` that names another host (`//x`).                                                                                            |
| `sharedUrlQueryRedact({ query, all? })`                                                                | Returns `query` with the value of every sensitive parameter (`token`, `code`, `key`, `secret`, `signature`, `password`, `state` and the like, in any case) replaced by `REDACTED`; `all: true` replaces every value. Keys and order stay.                                                                                  |

</details>

<details><summary><b>Mutation score</b></summary>

`pnpm test:mutation` runs [Stryker](https://stryker-mutator.io) over `src/shared-*.ts` with the Package's tests and fails below a **floor of 90%**. The score today is 92.86%, above the floor. `shared-openapi.ts` (94.44%) and `shared-url.ts` (88.68%) have the most survivors. Raise the floor as tests allow; never lower it to pass. CI runs it for every Package.

</details>

**Needs** nothing: no peers and no env.
