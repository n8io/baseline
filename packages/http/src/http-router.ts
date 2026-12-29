import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { httpQueryGetRouteCreate } from "./http-query-get-route.ts";
import { httpValidationHook } from "./http-validation-hook.ts";

// RFC 10008 and RFC 5789: a QUERY or a PATCH without a media type fails. One its route does not take
// already answers 415. A merge patch may leave every field out, so without this a PATCH with no
// Content-Type would skip validation and change nothing.
const contentTypeRequire: MiddlewareHandler = async (c, next) => {
	if (c.req.header("Content-Type") === undefined) throw new HTTPException(400);
	await next();
};

/**
 * A router whose failed request validation answers 400 `ValidationFailed` with one JSON Pointer per
 * issue.
 *
 * A read that takes input is one QUERY route (RFC 10008) with a JSON body. A route that sets
 * `"x-query-get": true` is also answered as a GET, with the body's fields in the query string
 * (`?limit=2&tag=a&tag=b`), through the same middleware, schema and handler; only the QUERY is in
 * the OpenAPI document. Without the flag a route is QUERY only, since input in a URL lands in
 * proxy logs and history; it is QUERY only too when it declares its own `request.query`. A route
 * that sets the flag over a body that is not an object schema, or over a field a query string
 * cannot carry (nested, a mixed union, a `z.date()`), throws a `TypeError` naming the route (and the
 * field) when `openapi` registers it, so at boot.
 * A QUERY or a PATCH must name its body's media type: without a `Content-Type` it answers
 * 400, and with one that is not JSON it answers 415, after the middleware registered before the
 * route (authentication) has run.
 *
 * Add routes to the router this returns: a router made from it with `basePath()` does none of this.
 */
export const httpRouterCreate = (): OpenAPIHono => {
	const router = new OpenAPIHono({ defaultHook: httpValidationHook });
	const openapi = router.openapi;
	// mutates: the router is new here, and `openapi` is the one place every route passes through.
	// biome-ignore lint/complexity/useMaxParams: @hono/zod-openapi fixes the shape of `openapi`.
	router.openapi = ((route, handler, hook) => {
		const get = httpQueryGetRouteCreate(route);
		if (get !== undefined) {
			openapi(
				get,
				(c: Context) => {
					// mutates: the handler reads its input as the QUERY's body, whichever method carried it.
					c.req.addValidatedData("json", c.req.valid("query" as never));
					return (handler as (c: Context) => Response | Promise<Response>)(c);
				},
				hook as never,
			);
		}
		if (route.method !== "query" && route.method !== "patch")
			return openapi(route, handler, hook);
		const middleware = [contentTypeRequire, route.middleware ?? []].flat();
		return openapi({ ...route, middleware }, handler, hook);
	}) as typeof router.openapi;
	return router;
};
