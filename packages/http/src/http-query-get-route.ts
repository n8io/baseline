import { type RouteConfig, z } from "@hono/zod-openapi";
import {
	httpQueryGetInputCreate,
	httpQueryGetInputIsObject,
	httpQueryGetInputIsText,
	httpQueryGetInputUnreadableName,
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
 * `undefined` when it declares a query schema of its own or has no JSON body with a Zod schema.
 *
 * Throws a `TypeError` naming the route when a route that opts in has a body that is not an object
 * schema (a union, a record, a list), and naming the route and the field when it has a field a query
 * string cannot carry (nested, a mixed union, a `z.date()`), so it fails at boot and not as a 404 on GET.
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
	if (!httpQueryGetInputIsObject(schema)) {
		throw new TypeError(
			`httpRouterCreate: QUERY ${route.path} sets "x-query-get": true, but its body is not an object schema, so a query string cannot carry it: make the body an object, or remove the flag`,
		);
	}
	const unreadable = httpQueryGetInputUnreadableName(schema);
	if (unreadable !== undefined) {
		throw new TypeError(
			`httpRouterCreate: QUERY ${route.path} sets "x-query-get": true, but a query string cannot carry its body field "${unreadable}": make the field text, a number, a boolean or a list of those, or remove the flag`,
		);
	}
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
