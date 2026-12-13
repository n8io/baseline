import { type RouteConfig, z } from "@hono/zod-openapi";
import {
	httpQueryGetInputCreate,
	httpQueryGetInputIsText,
} from "./http-query-get-input.ts";

const bodySchemaRead = (route: RouteConfig): z.ZodType | undefined => {
	const media = route.request?.body?.content["application/json"];
	const schema = media !== undefined && "schema" in media ? media.schema : 0;
	return schema instanceof z.ZodType ? schema : undefined;
};

/**
 * The GET form of a QUERY route: the same route with its JSON body's fields read from the query
 * string and checked by the body's own schema, and left out of the OpenAPI document, where the
 * QUERY is the one documented way. `undefined` unless `route` is a QUERY that sets
 * `"x-query-get": true` (opt-in, since input in a URL lands in proxy logs and history), and
 * `undefined` when it declares a query schema of its own or takes input a query string cannot
 * carry (anything nested).
 */
export const httpQueryGetRouteCreate = (
	route: RouteConfig,
): RouteConfig | undefined => {
	if (
		route.method !== "query" ||
		route["x-query-get"] !== true ||
		route.request?.query !== undefined
	) {
		return undefined;
	}
	const schema = bodySchemaRead(route);
	if (schema === undefined) return undefined;
	const read = httpQueryGetInputCreate(schema);
	if (read === undefined) return undefined;
	const { body: _, ...request } = route.request ?? {};
	return {
		...route,
		hide: true,
		method: "get",
		request: {
			...request,
			query: z.preprocess(
				(query) => (httpQueryGetInputIsText(query) ? read(query) : query),
				schema,
			),
		},
	};
};
