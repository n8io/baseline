import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { httpQueryGetRouteCreate } from "./http-query-get-route.ts";
import { httpValidationHook } from "./http-validation-hook.ts";

// `application/json`, or a `+json` type, with any parameters.
const jsonType = /^application\/([a-z0-9.-]+\+)?json(\s*;.*)?$/i;

/**
 * A router whose failed request validation answers 400 `ValidationFailed` with one JSON Pointer per
 * issue.
 *
 * A read that takes input is one QUERY route (RFC 10008) with a JSON body. The router also answers
 * it as a GET, with the body's fields in the query string (`?limit=2&tag=a&tag=b`), through the
 * same schema and handler; only the QUERY is in the OpenAPI document. A route stays QUERY only
 * when its input is nested or it sets `"x-query-only": true`. A QUERY must name its body's media
 * type: without a `Content-Type` it answers 400, and with one that is not JSON it answers 415.
 */
export const httpRouterCreate = (): OpenAPIHono => {
	const router = new OpenAPIHono({ defaultHook: httpValidationHook });
	router.use(async (c, next) => {
		if (c.req.method === "QUERY") {
			const type = c.req.header("Content-Type");
			if (type === undefined) throw new HTTPException(400);
			if (!jsonType.test(type.trim())) throw new HTTPException(415);
		}
		await next();
	});
	const openapi = router.openapi;
	// mutates: the router is new here, and `openapi` is the one place every route passes through.
	// biome-ignore lint/complexity/useMaxParams: @hono/zod-openapi fixes the shape of `openapi`.
	router.openapi = ((route, handler, hook) => {
		const get = httpQueryGetRouteCreate(route);
		if (get !== undefined) {
			openapi(
				get,
				(c: Context) => {
					// The handler reads its input as the QUERY's body, whichever method carried it.
					c.req.addValidatedData("json", c.req.valid("query" as never));
					return (handler as (c: Context) => Response | Promise<Response>)(c);
				},
				hook as never,
			);
		}
		return openapi(route, handler, hook);
	}) as typeof router.openapi;
	return router;
};
