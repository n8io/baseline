# Changing an API shape

Read when a change adds, renames or removes a field, an error or a route under `/api/v1`, or picks a route's method. Check it before you push: `pnpm api-check` (needs `oasdiff` on `PATH`; it prints the install line when it is missing). It builds the OpenAPI document of `origin/main` and of your working tree, and runs `oasdiff breaking --fail-on ERR`, with a removed operationId or tag raised from info to an error. CI's `check` job runs the same command. Then, while the Project has the `sdk` piece (`pieces.md`), run its `sdk-generate` script: it rewrites the SDK in `clients/sdk` (`openapi.json` and the generated `sdk.ts`) from the same document, and `check` fails while the committed files differ from what it writes. The OpenAPI document declares a `bearer` scheme and requires it on every operation, and `/api/v1/docs` shows it as an interactive reference with an Authorize button (a removable piece; see `pieces.md`).

## What oasdiff allows

- A new optional request field. A new required one is breaking: add it optional.
- A new response field.
- A new error code on a status the route already answers, or a new status. Problem `code` is an extensible enum, so a client treats an unknown code as its status's general failure.
- A removed response field, but only one release after it was marked `deprecated: true`.
- Every `sort` value is contract: narrowing the list is breaking. A list's `sort` is an array of enum strings (`["-updatedAt", "name"]`, [ADR 0015](https://github.com/n8io/baseline/blob/main/docs/adr/0015-a-list-sorts-by-an-ordered-list-of-fields.md)): adding a field to the enum is not breaking, removing one is.

## Expand, then contract

A rename or a removal is two releases. First add the new shape beside the old one and mark the old one `deprecated: true`. Remove the old one in a later release, once no client reads it. Never do both in one change.

## Problem titles and statuses

`httpErrorBodyCreate(error, status)` sets `title` to the status's reason phrase, `code` to the error's `type` and the RFC 9457 `type` URI reference to `urn:baseline:problem:<kebab-code>` (`about:blank` when the code only restates the status):

| Status | Title                |
| ------ | -------------------- |
| 400    | Bad Request          |
| 401    | Unauthorized         |
| 403    | Forbidden            |
| 404    | Not Found            |
| 409    | Conflict             |
| 422    | Unprocessable Entity |
| 429    | Too Many Requests    |

A Use case's error union becomes the route's statuses. Each `type` in the union needs an entry in its Model's `<model>-error-status.ts` table (at the context's root and exported from `index.ts`, so pages map a failed Result through it too instead of copying statuses), and a route lists the types it can answer in `httpErrorResponsesCreate(table, types)`. Adding a type to a union adds a code, or a whole status, to every route that returns it, so run `pnpm api-check` after changing a union.

Type that table `as const satisfies Record<InvoiceError["type"], number>`, not with `HttpErrorStatus` from `@n8io/baseline-http`: a context's root imports no HTTP package (the architecture test refuses it), and `adapters/inbound/` files import the table from `../index.ts`.

Give a route its error list inline, or declare it `as const`: `httpErrorResponsesCreate` takes a `readonly` list. Typing the list as a plain `string[]` fails type-checking, because the types must be keys of the table.

## Request shape

Each method has one job ([ADR 0013](https://github.com/n8io/baseline/blob/main/docs/adr/0013-reads-with-input-are-query.md), [ADR 0014](https://github.com/n8io/baseline/blob/main/docs/adr/0014-post-put-patch-one-job-each.md)). `scripts/api-shape.ts` checks every operation of the OpenAPI document in `test/integration/server-wiring.test.ts`.

| Method | Job                                                                                  | Input                                                              |
| ------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| GET    | Read what the URL names (`GET /invoices/{invoiceId}`)                                | The path only                                                      |
| QUERY  | Read with input: a list's page, filters and sort, a search (`QUERY /invoices`)       | A JSON body, `required: true`                                      |
| POST   | Create with a server-made id (201), or run a business verb (a command route, below)  | A JSON body, or none for a verb                                    |
| PATCH  | Change some fields of one resource: a field left out stays, `null` clears a nullable | A `application/merge-patch+json` body (RFC 7396), `required: true` |
| PUT    | Store the whole resource at a URL the client picks, creating or replacing it         | A JSON body, `required: true`                                      |
| DELETE | Remove one resource                                                                  | The path only                                                      |

- No route declares a query parameter (`request.query`), and a read is never a POST. Headers carry only what describes the request (`Authorization`, `If-Match`), never business input.
- A QUERY's body schema is a `z.strictObject` of the Use case's input fields with their real types (`z.number()`, `z.boolean()`, `z.array(...)`): nothing is coerced from text. A list with every field left out is `QUERY` with `{}`.
- A QUERY route is QUERY only by default. `"x-query-get": true` in `createRoute` also answers it as a GET with the same fields in the query string (`?limit=2&archived=true&tag=a&tag=b`), through the same schema and handler. Write nothing else for it: no second route, no test of its own beyond one that shows both forms agree. It is not in the OpenAPI document, so the SDK and CLI send QUERY.
- Set `"x-query-get": true` only when no field may hold personal data: a URL is logged by proxies and kept in history, and paths and queries carry none (AGENTS.md, Privacy). A route that sets it over a body that is not an object schema (a union, a record, a list), or over a field a query string cannot carry (an object, a list of objects, a mixed union, a `z.date()`), throws at boot: the body case names the route, the field case names the route and the field.
- A list's `sort` is an ordered list of `field` or `-field`, each from the route's enum, the first the primary sort, a field at most once, the default `["-createdAt"]` (`sortListSchemaCreate`, `data.md`). In the GET form the key repeats: `?sort=-updatedAt&sort=name`. Build the schema with the helper, so a value outside the enum is a 400 before any repository code runs.
- A PATCH body is a JSON Merge Patch (RFC 7396): `createRoute` declares it under `application/merge-patch+json`, every field is optional, and a field left out stays. A nullable field takes `null` to clear it. The SDK sends that `Content-Type`.
- A GET of one resource and a PATCH answer a strong `ETag` (RFC 9110 8.8.3), the SHA-256 of the response body, so any field that changes changes it, even `archivedAt` set alone by a Schedule. A PATCH or DELETE takes an optional `If-Match` (RFC 9110 13.1.1): a list of ETags or `*`, compared strongly, so a weak tag never matches. When none matches it answers 412 with the context's precondition error, and left out the write is unconditional (no 428). The route passes the header to the Use case as a `precondition` function on the locked row, so the check shares the write's transaction. The route declares the `If-Match` request header, the `ETag` response header and the 412 in OpenAPI.
- A QUERY needs `Content-Type: application/json`: without one it answers 400, with another type 415 (RFC 10008).
- The SDK sends a failed GET, HEAD, QUERY, PUT or DELETE again, since each is idempotent. It never repeats a POST or a PATCH.

## Route conventions

- Every route sets `operationId` to the name of the Use case its handler calls (`invoiceCreate`) and exactly one tag, its Model in camelCase (`tags: ["invoice"]`). Generated SDK methods and CLI commands take their names from both, so a renamed or removed operationId or tag is breaking: `pnpm api-check` fails on it. A route has one operationId, so once it ships keep it; a new name waits for the next API major (`/api/v2`). Every route also sets a one-line `summary`, a verb and `one <model>` with no article (`Create one invoice`, `List invoices, one page at a time`), so `model-create`'s rename reads well: it is the CLI command's help and the SDK function's doc comment. `test/integration/server-wiring.test.ts` checks every operation, and `model-create` writes all three for a new Model.
- A business verb beyond create, update and delete is a command route: `POST /<things>/{<thing>Id}/<verb>` (`POST /invoices/{invoiceId}/void`). It answers 200 with the changed resource. A path parameter names its subject, then what the value is, in every route file: `:invoiceId`, `:teamSlug`, `{lineNumber}`, never a bare `:id` or `:slug` (A17).
- A derived value a client needs, such as `isOverdue`, comes from the Use case, because a route never calls a model function (A3). `invoiceGet` reads the invoice and the Clock and returns `ok({ invoice, isOverdue: invoiceIsOverdue(invoice, now) })`, the Model and the value side by side (spreading the Model in a Use case fails A29), and the route answers `{ ...invoice, isOverdue }`. One that depends on the time is worked out after the cache read, never cached.
- A request that names another Model's id that does not exist answers 422 (the request is well formed, its reference is not). 404 is only for the resource in the path.
- An upsert (`PUT` that creates or replaces) answers 201 when it created and 200 when it replaced (RFC 9110, section 9.3.4).
