import { createHash } from "node:crypto";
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

// RFC 9110 13.1.1: the members of an If-Match header, each ETag as sent (a weak one keeps its `W/`)
// or `*`; none when the header is absent. A header with no valid member yields an empty list, which
// matches nothing.
export const fooHttpIfMatchParse = (
	header: string | undefined,
): string[] | undefined =>
	header === undefined
		? undefined
		: (header.match(/(?:W\/)?"[^"]*"|\*/g) ?? []);

// RFC 9110 8.8.3: a strong ETag of a response body: its SHA-256, so any change to the representation
// changes it, whichever field moved (the scheduled archive sets only `archivedAt`).
export const fooHttpEtagCreate = (body: object): string =>
	`"${createHash("sha256").update(JSON.stringify(body)).digest("base64url")}"`;

// RFC 9110 13.1.1: whether an If-Match list holds `*` or the strong ETag; a weak member never does.
export const fooHttpIfMatchIsMet = (
	members: readonly string[],
	etag: string,
): boolean => members.includes("*") || members.includes(etag);

// The ETag header in a route's OpenAPI definition.
export const fooHttpEtagHeadersSchema = z.object({
	ETag: z.string().openapi({
		description: "The strong ETag of this representation (RFC 9110 8.8.3).",
	}),
});

// The optional If-Match request header (RFC 9110 13.1.1) in a route's OpenAPI definition.
export const fooHttpIfMatchSchema = z.object({
	"If-Match": z.string().optional().openapi({
		description:
			"ETags from an earlier read, or *. The write answers 412 when none matches the foo's current ETag; left out, it is unconditional.",
	}),
});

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

// A JSON response that also carries the foo's `ETag` header.
export const fooHttpEtagResponseCreate = <S extends z.ZodType>(
	schema: S,
	description: string,
) => ({
	...fooHttpJsonCreate(schema, description),
	headers: fooHttpEtagHeadersSchema,
});
