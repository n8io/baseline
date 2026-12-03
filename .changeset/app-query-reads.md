---
"app": major
---

A read with input is now a QUERY route (RFC 10008), and each HTTP method has one job (ADR 0013, ADR 0014, `docs/agents/api.md`). `fooList` and `barList` moved from `GET` with query parameters to `QUERY` with a typed JSON body, so nothing is coerced from text and the per-context `queryBoolean` helper is gone. The same URLs still answer a GET with the same fields in the query string, because `httpRouterCreate` serves every QUERY route both ways from one schema and handler. The OpenAPI document is now 3.2.0, the first version that names QUERY, and the generated SDK's list functions take the input as their body argument (`fooList({ limit: 10 })`, `fooList({})`).

`test/integration/server-wiring.test.ts` now checks every operation's request shape with `scripts/api-shape.ts`: no route declares a query parameter, a GET or DELETE takes no body, a PUT, PATCH or QUERY needs one marked `required: true`, and a POST never targets one resource. `pnpm api-smoke` calls QUERY reads with an empty body. `pnpm api-check` reads a base document's GET-with-query-parameters as the QUERY it became, so the move itself is not a breaking change.

To upgrade a Project: change each list route from `method: "get"` with `request.query` to `method: "query"` with a required JSON body built from the Use case's input fields (see `foo-routes.ts`), read it with `c.req.valid("json")`, delete the context's `queryBoolean` and `z.coerce` calls, set the document version in `src/server.ts` to `3.2.0`, and run `pnpm sdk-generate`. A PUT that creates now answers 201 (200 when it replaces).
