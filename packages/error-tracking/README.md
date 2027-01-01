# @n8io/baseline-error-tracking

**Every error you log becomes an Error report, titled by your log message, linked to its trace and never carrying the error's own message**, sent without ever slowing or failing a request.

```sh
pnpm add @n8io/baseline-error-tracking
```

<p align="center"><img src="https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/error-tracking-report.svg" width="880" alt="One logger.error call with a DatabaseError whose message holds an email address. The log line goes to stdout; loggerErrorListen hands the same error to an Error report with its class, error.code and error.constraint tags, stack frames and trace id. The error's message is struck out of both."></p>

## Guarantees

| You get                           | How                                                                                                                                                        |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Report by logging**             | Wired to `loggerErrorListen`, every error logged at error or fatal is reported. Callers keep calling `logger.error`.                                       |
| **No error message, ever**        | The report is built from the logger's safe shape: class names, stack frames, cause chain, `code` and `constraint`. The error itself is never sent.         |
| **A title that says what failed** | The report's title is the class name and the message you logged the error with, which is fixed text, then the error's `code`.                              |
| **Linked to its trace**           | Inside an active span, the report carries its trace id and span id.                                                                                        |
| **Never in the way**              | `report` returns at once and never throws. Each send times out after 5 s; `close()` waits about 2 s at most for the reports in flight.                     |
| **Errors in the page too**        | A browser client reports what breaks in the page, with the last clicks and requests, through a route on your own origin that an ad blocker does not block. |
| **Only what a report needs**      | An allowlist drops anything else the SDK adds, such as the host name. Nothing global is installed: no process handler, module hook or tracer provider.     |
| **A wrong DSN fails at boot**     | A `dsn` that is not a valid DSN throws, so a typo does not look like a working setup.                                                                      |
| **Swap the vendor in one line**   | `ErrorTracking` names no vendor: a new `errorTracking<Vendor>Create` adapter here and one line in the Project, and callers do not change.                  |

## Example

```ts
import { errorTrackingSentryCreate } from "@n8io/baseline-error-tracking/sentry";
import { loggerErrorListen } from "@n8io/baseline-logger";

const { APP_ENV: environment, SENTRY_DSN: dsn } = ENV;
if (dsn) {
	const errorTracking = errorTrackingSentryCreate({ dsn, environment });
	const stop = loggerErrorListen((error, message) =>
		errorTracking.report(error, message),
	);
	const close = async () => {
		stop();
		await errorTracking.close();
	};
	resources.push({ close, name: "error tracking" });
}
```

### Errors in the browser

The page posts to your own Server, which logs each report, so any log platform has it, and with a DSN sends it to Sentry:

```ts
// The Server, on a rate-limited route: anyone can post to it.
import { errorTrackingSentryRelayCreate } from "@n8io/baseline-error-tracking/sentry";

// Logs each report, and with a `dsn` sends it to Sentry too.
const relay = errorTrackingSentryRelayCreate({ dsn, environment });
app.post("/error-reports", rateLimit, bodyLimit, (c) => relay(c.req.raw));
```

```ts
// The page, loaded with import() so it adds nothing to the first script.
import { errorTrackingSentryBrowserCreate } from "@n8io/baseline-error-tracking/sentry-browser";

// The release, such as the commit your build wrote into the page, names the deploy on each report.
errorTrackingSentryBrowserCreate({
	path: "/error-reports",
	vendor: { release: import.meta.env.APP_RELEASE },
});
```

The relay trusts nothing the page sends. It builds each report anew from class names, stack frames, the page's path, the browser's User-Agent and the last clicks, page changes and requests. A message, a typed value, a query and the person's IP address never leave your Server, and a part of a path that may be an id becomes `:id`. The page's release is kept only when it is at most 200 letters, digits, `_`, `.`, `+` or `-`, and not `.` or `..`, so an email, a path or a name such as `app@1.2.3` is dropped.

Sentry has its own entry, `@n8io/baseline-error-tracking/sentry`; the root exports only `ErrorTracking`. Without `SENTRY_DSN`, errors are only logged, the page's too; with it, `close` runs as a shutdown step. There is no stand-in: with no DSN, the Project skips the connection. Code that reports takes an `ErrorTracking`, so its tests pass one (`report`, `close` and `Symbol.asyncDispose`) that records what it was handed. A test of the wiring points `dsn` at a local HTTP server, as the Template's `src/error-tracking-open.test.ts` does; no account or network needed.

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                                                                                  | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ErrorTracking`                                                                                                                                                         | `report(error, message?)` and `close()`; `message` is the fixed text the error was logged with, and becomes the title, so never put input in it (the page's client ignores it: nothing is logged there); `await using` calls `close()` when its block ends. `report` never throws: a report that cannot be sent is dropped, and one Sentry refuses is logged at warn. Nothing is sent after `close()`.                                                                                                                                                                                                                                                                                            |
| `@n8io/baseline-error-tracking/sentry`: `errorTrackingSentryCreate({ dsn, environment, entryPoint?, vendor? })`, `ErrorTrackingSentryOptions`                           | Reports to Sentry's ingestion API with `@sentry/core`'s `ServerRuntimeClient` and `fetch`, with a 5 s timeout per send. `vendor` takes Sentry's own `release`, `dist` and `sampleRate`, outside the contract; its type is not exported, so write the object inline in the Project's wiring file. It throws on a `dsn` that is not a Sentry DSN or a `vendor` key it would ignore. The report is built from `loggerErrSerialize`, the logger's safe shape; `code` and `constraint` become the `error.code` and `error.constraint` tags, `entryPoint` the `entry_point` tag, and the `queue` and `schedule` names the error was logged with (`loggerErrorTagsGet`) the `queue` and `schedule` tags. |
| `@n8io/baseline-error-tracking/sentry`: `errorTrackingSentryRelayCreate({ dsn?, environment, logger? })`, `ErrorTrackingSentryRelay`, `ErrorTrackingSentryRelayOptions` | Returns `(request) => Promise<Response>` for the route the page posts to. It logs each report at `warn` with `exception.type`, `exception.stacktrace`, `url.path` and `user_agent.original`, and without a `dsn` stops there. It answers 400 to what holds no error, 502 when Sentry cannot be reached, else Sentry's own status and rate-limit headers, so the page's client slows down when told to. It never throws once created, and throws on a `dsn` that is not a Sentry DSN.                                                                                                                                                                                                              |
| `@n8io/baseline-error-tracking/sentry-browser`: `errorTrackingSentryBrowserCreate({ path, vendor? })`, `ErrorTrackingSentryBrowserOptions`                              | Reports the page's uncaught errors, unhandled rejections and whatever `report` is handed, with `@sentry/browser` (an optional peer). Errors only: no tracing, sessions or screen recordings. A click is named by its element's tag, id and type, never its text. `vendor` takes `release` alone, outside the contract; any other key throws.                                                                                                                                                                                                                                                                                                                                                      |

</details>

<details><summary><b>Why not <code>@sentry/node</code></b></summary>

`@sentry/node` depends on `@sentry/bundler-plugins`, which installs the Sentry CLI (licensed FSL-1.1-Apache-2.0, 22 MB, with a native parser) in every production install, and installs module hooks that `@n8io/baseline-telemetry` already owns. `@sentry/core` is MIT, Sentry's own, and is what `@sentry/node` is built on.

</details>

<details><summary><b>In the Template</b></summary>

`src/error-tracking-open.ts` does the wiring in the Example, and `src/error-tracking-browser-open.ts` the browser's. With a DSN, the first adds a shutdown step named `error tracking`. `SENTRY_DSN` is optional: without it, nothing is reported, and errors are still logged. `pnpm piece-remove error-tracking` deletes the piece.

</details>

<details><summary><b>Mutation score</b></summary>

`pnpm test:mutation` runs [Stryker](https://stryker-mutator.io) over `src/error-tracking-*.ts` (the report and its exceptions, the field allowlist, the send, the vendor-key check, the page's client, the relay and what it lets through) with the Package's tests and fails below a **floor of 90%**. The score today is 94.02% (440 killed, 28 survived of 468 mutants). Eight survivors are in the page's client, which hands settings to `@sentry/browser` that a test page shows no effect of. Most others change nothing a report can show, such as a fallback text that is dropped either way. Raise the floor as tests allow; never lower it to pass. CI runs it for every Package.

</details>

**Needs** `@opentelemetry/api` as a peer, a DSN (the Template reads `SENTRY_DSN`), and `LOG_LEVEL` at `error` or below when reports come through `loggerErrorListen`: a level the logger turns off reaches no listener. Runs on Sentry.
