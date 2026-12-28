# @n8io/baseline-http

**Every API error answers in one shape**: RFC 9457 problem bodies with the request's trace id, OpenAPI error responses checked against your Use cases' errors, and secure defaults for the Hono app around them.

```sh
pnpm add @n8io/baseline-http
```

![A request passes secure headers, the CSRF check on cookie routes, route validation and the handler to a response; a refused origin, a failed validation, a thrown error and an unknown path all answer one problem+json body, and an opted-in QUERY route is also answered as a GET.](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/http-request.svg)

```json
{
	"type": "urn:baseline:problem:foo-not-found",
	"status": 404,
	"title": "Not Found",
	"code": "FooNotFound",
	"instance": "urn:baseline:trace:4bf92f3577b34da6a3ce929d0e0e4736",
	"traceId": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```

## Guarantees

| You get                                       | How                                                                                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **One error shape**                           | Validation failures, business errors, refused requests and crashes all answer `application/problem+json` (RFC 9457): `type`, `status`, `title`, `instance`, `code`, `traceId`. |
| **No leaked text**                            | A body never carries a thrown error's message or the caller's input; validation details name only what the schema expects. A crash is a logged 500 `InternalError`.            |
| **Errors you can find**                       | `traceId` is the request's trace, so a caller's report leads straight to its spans and logs.                                                                                   |
| **Pointers to bad input**                     | A failed request validation is 400 `ValidationFailed` with one JSON Pointer per issue.                                                                                         |
| **Docs that match the code**                  | `httpErrorResponsesCreate` declares a route's error responses from the same table it answers with; a business error missing from the table fails type-checking.                |
| **New error codes are not breaking**          | Codes are an `x-extensible-enum`, so the API diff accepts a new code on a status a route already declares.                                                                     |
| **Secure headers and a nonce CSP**            | HSTS, `nosniff`, `Referrer-Policy` and an enforced CSP whose `script-src` takes a fresh nonce per request.                                                                     |
| **CSRF refused on cookie routes**             | A cross-site form, multipart or text POST answers 403; JSON and bearer requests pass. Checks the configured public origin, never the request's Host.                           |
| **No 502s from stale keep-alive connections** | Idle connections stay open 65 s, longer than a balancer's usual 60 s.                                                                                                          |
| **A close that finishes requests**            | `httpServerClose` stops accepting connections and resolves once open requests finish.                                                                                          |
| **Spans named after routes**                  | `POST /api/v1/foos`, not `POST`.                                                                                                                                               |

## Example

Wire the app once:

```ts
import {
	httpCsrfCreate,
	httpErrorHandle,
	httpNotFoundHandle,
	httpRouterCreate,
	httpSecureHeadersCreate,
} from "@n8io/baseline-http";
import { except } from "hono/combine";

export const app = httpRouterCreate();
app.onError(httpErrorHandle);
app.use(httpSecureHeadersCreate());
app.use("*", except(["/api/*"], httpCsrfCreate({ origin: ENV.APP_URL })));
app.route("/api/v1/foos", fooRoutesCreate(useCases.fooUseCases));
app.all("/api/*", httpNotFoundHandle);
```

Add `app.use(httpRouteName)` to name spans after routes. On the `node:http` server, call `sharedKeepAlive(server)` from `@n8io/baseline-shared` once, and `await httpServerClose(server)` on shutdown.

A route maps each business error to a status once, and its docs and answers both read that map: see "A whole route".

Test a route with Hono's `app.request()`: the problem body comes back as JSON, with no server and no mocks.

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                                                 | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `httpRouterCreate()`                                                                                                                   | An `OpenAPIHono` router whose request validation answers 400 `ValidationFailed` with a problem body. A QUERY route (RFC 10008: a read whose input is a JSON body) is answered as a GET too, with the same fields in the query string and through the same schema and handler, only when its route config sets `"x-query-get": true` (opt-in: input in a URL lands in proxy logs and history); only the QUERY is in the OpenAPI document. A route with nested input stays QUERY only. A QUERY or a PATCH without a `Content-Type` answers 400, and with one its route does not take, 415.                                                                                                                                                                                                                                                                                                                                                         |
| `httpErrorHandle`, `httpErrorHandleCreate({ logger? })`, `HttpErrorHandleOptions`                                                      | `app.onError`. A thrown error with a 4xx `httpStatus` and a `type` (authn's 401s) answers that status and code; a Hono 4xx `HTTPException` answers its status (400 `ValidationFailed`, 413 `PayloadTooLarge`, 415 `UnsupportedMediaType`); anything else is a logged 500 `InternalError`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `httpNotFoundHandle`                                                                                                                   | The API's not-found route: a JSON 404 `NotFound`, never HTML.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `httpErrorBodyCreate(error, status)`                                                                                                   | The problem body for a business error; `code` is the error's `type`. `{ type, extensions }` adds your own members (RFC 9457), never replacing a standard one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `httpForwardedParse(header)`, `httpForwardedNodeAddress(node)`, `HttpForwardedElement`                                                 | Parse an RFC 7239 `Forwarded` header into one `{ by, for, host, proto }` element per proxy (quotes removed, malformed pairs skipped, and no elements at all for a header with an unterminated quote), and take the address out of a `for` or `by` value (no port, no IPv6 brackets). They trust nothing: which entry is yours is the caller's decision.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `httpProblemHeaders`                                                                                                                   | `Content-Type: application/problem+json`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `HttpProblem`                                                                                                                          | The problem body type: `type` (`about:blank` when `code` only restates the status, else `urn:baseline:problem:<kebab-code>`), `status`, `title`, optional `instance` (the URN `urn:baseline:trace:<traceId>`, which names this occurrence), `code` (an extension member), optional `traceId` and `errors` (`{ pointer, detail }[]`). `traceId` is absent only when nothing traces the request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `HttpErrorStatus<E>`                                                                                                                   | A bounded context's map from error `type` to status; a missing type fails type-checking.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `httpErrorResponsesCreate(table, types)`, `HttpErrorResponses`                                                                         | A route's OpenAPI error responses: one `application/problem+json` entry per status, listing the error types that answer with it, typed so the handler may return those statuses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `httpRouteName`                                                                                                                        | Middleware that names the HTTP server span after the route that answered and sets `http.route`. Catch-all routes (a pattern ending in `*`) keep the name something else gave them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `httpCsrfCreate({ origin })`                                                                                                           | Hono's `csrf()` for cookie-authenticated routes. A form, multipart or text POST answers 403 unless `Sec-Fetch-Site` is `same-origin` or `Origin` is the configured public `origin` (`https://app.example`, no path; anything else throws a `TypeError`). The request's Host and `X-Forwarded-Proto` are never read.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `httpPublicOriginCreate({ origin })`                                                                                                   | Gives later handlers the request on the configured public origin, not the proxy's hop, so React Router accepts a page's form post behind a proxy that ends TLS. Never reads `X-Forwarded-*`. Throws a `TypeError` on an `origin` that is not an http(s) origin.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `httpSecureHeadersCreate({ connectSrc?, imgSrc?, permissionsPolicy?, scriptSrc?, styleSrc?, workerSrc? })`, `HttpSecureHeadersOptions` | Hono's secure headers plus an enforced CSP (`default-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `upgrade-insecure-requests`) plus a deny-all Permissions-Policy, whose `script-src` takes a fresh nonce per request: `c.get("secureHeadersNonce")`. `connectSrc` adds origins the page's own scripts may reach (an API, a stream); `httpSecureHeadersCreate()` with no `connectSrc` adds none. `scriptSrc` adds sources to `script-src` after the nonce (`'wasm-unsafe-eval'` for a page that compiles WebAssembly); without it there are none. `imgSrc`, `styleSrc` and `workerSrc` each add that directive with `'self'` and the sources given (an avatar host, `data:`, `blob:`); without them the policy has none. `permissionsPolicy: { camera: ["self"] }` lets the app's own pages use a feature the Permissions-Policy denies (camera, geolocation, microphone, payment, USB). |
| `httpServerClose(server)`                                                                                                              | Stops accepting connections, closes idle keep-alive sockets every 100 ms, and resolves once every open request finishes. It never cuts a running request off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

</details>

<details><summary><b>A whole route</b></summary>

```ts
import { createRoute } from "@hono/zod-openapi";
import {
	type HttpErrorStatus,
	httpErrorBodyCreate,
	httpErrorResponsesCreate,
	httpProblemHeaders,
	httpRouterCreate,
} from "@n8io/baseline-http";

const fooErrorStatus = {
	FooNotFound: 404,
} as const satisfies HttpErrorStatus<FooError>;

const fooGetRoute = createRoute({
	method: "get",
	path: "/{fooId}",
	request: { params: FooParams },
	responses: {
		200: {
			content: { "application/json": { schema: FooResponse } },
			description: "The foo",
		},
		...httpErrorResponsesCreate(fooErrorStatus, ["FooNotFound"]),
	},
});

export const fooRoutesCreate = (u: FooUseCases) =>
	httpRouterCreate().openapi(fooGetRoute, async (c) => {
		const result = await u.fooGet(c.req.valid("param"));
		if (!result.ok) {
			const status = fooErrorStatus[result.error.type];
			return c.json(
				httpErrorBodyCreate(result.error, status),
				status,
				httpProblemHeaders,
			);
		}
		return c.json(fooResponse(result.value), 200);
	});
```

</details>

<details><summary><b>A validation failure</b></summary>

```json
{
	"type": "urn:baseline:problem:validation-failed",
	"status": 400,
	"title": "Bad Request",
	"code": "ValidationFailed",
	"instance": "urn:baseline:trace:4bf92f3577b34da6a3ce929d0e0e4736",
	"traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
	"errors": [
		{
			"pointer": "/name",
			"detail": "Too small: expected string to have >=1 characters"
		}
	]
}
```

Each `pointer` is an RFC 6901 JSON Pointer into the request part that failed. Zod's "Unrecognized keys" message would repeat the caller's key names, so it reads `Unrecognized key`.

</details>

<details><summary><b>Mutation score</b></summary>

`pnpm test:mutation` runs [Stryker](https://stryker-mutator.io) over `src/http-*.ts` with the Package's tests and fails below a **floor of 90%**. The score today is 99.42% (170 killed, 1 survived of 171 mutants). The survivor is equivalent: `/[^A-Za-z]+/` and `/[^A-Za-z]/` in `httpExceptionCode` give the same code, because an empty word adds nothing once the words are joined. Raise the floor as tests allow; never lower it to pass. CI runs it for every Package.

</details>

**Needs** `hono`, `@hono/zod-openapi`, `zod` and `@opentelemetry/api` as peers. No env.
