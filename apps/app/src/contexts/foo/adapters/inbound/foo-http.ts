import { z } from "@hono/zod-openapi";
import { httpErrorBodyCreate, httpProblemHeaders } from "@n8io/baseline-http";
import type { Context } from "hono";
import type { FooError } from "../../domain/errors.ts";
import { fooErrorStatus } from "../../foo-error-status.ts";

// The routes' shared HTTP parts. A route answers a Use case's error with its problem body; the
// status narrows to the error's own, so the route's declared responses still type-check.
export const fooHttpErrorAnswer = <T extends FooError["type"]>(
	c: Context,
	error: { type: T },
) => {
	const status: (typeof fooErrorStatus)[T] = fooErrorStatus[error.type];
	return c.json(httpErrorBodyCreate(error, status), status, httpProblemHeaders);
};

// RFC 9110 10.2.2: a 201 names the new resource in `Location`, a reference relative to the request's
// own path (`/api/v1/foos` answers `/api/v1/foos/<id>`).
export const fooHttpLocationCreate = (c: Context, id: string): string => {
	const url = new URL(c.req.url);
	url.pathname = `${url.pathname.replace(/\/$/, "")}/${encodeURIComponent(id)}`;
	return url.pathname;
};

// A 201 response in a route's OpenAPI definition: the JSON body and its `Location` header.
export const fooHttpCreatedCreate = <S extends z.ZodType>(
	schema: S,
	description: string,
) => ({
	...fooHttpJsonCreate(schema, description),
	headers: z.object({
		Location: z.string().openapi({
			description: "The new resource, relative to the request's origin.",
		}),
	}),
});

// A JSON response in a route's OpenAPI definition.
export const fooHttpJsonCreate = <S extends z.ZodType>(
	schema: S,
	description: string,
) => ({
	content: { "application/json": { schema } },
	description,
});
