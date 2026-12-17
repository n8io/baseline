import { createRoute, z } from "@hono/zod-openapi";
import { authnServerActorRequire } from "@n8io/baseline-authn-server";
import {
	type HttpErrorStatus,
	httpErrorResponsesCreate,
	httpRouterCreate,
} from "@n8io/baseline-http";
import type { FooUseCases } from "../../application/foo-use-cases.ts";
import type { FooError } from "../../domain/errors.ts";
import { Foo, FooListInput } from "../../domain/foo.ts";
import { fooErrorStatus } from "../../foo-error-status.ts";
import {
	fooHttpCreatedCreate,
	fooHttpErrorAnswer,
	fooHttpJsonCreate,
	fooHttpLocationCreate,
} from "./foo-http.ts";

// The route table is the API's view of the context's statuses; it fails type-checking if the two disagree.
fooErrorStatus satisfies HttpErrorStatus<FooError>;

// The API's own schemas: Model schemas carry no OpenAPI metadata. Dates go out as RFC 3339 UTC strings.
const FooResponse = z
	.object({
		id: Foo.shape.id,
		name: z.string(),
		createdBy: z.string(),
		createdAt: z.iso.datetime(),
		updatedAt: z.iso.datetime(),
		archivedAt: z.iso.datetime().nullable(),
	})
	.openapi("FooResponse");

const FooListResponse = z
	.object({
		items: z.array(FooResponse),
		nextCursor: z.string().nullable(),
		total: z.number().int().optional(),
	})
	.openapi("FooListResponse");

const FooCreateBody = z
	.strictObject({ name: Foo.shape.name })
	.openapi("FooCreateBody");

// A merge patch (RFC 7396, ADR 0014): every field is optional, a field left out stays, and `null`
// clears a nullable field.
const FooUpdateBody = z
	.strictObject({ name: Foo.shape.name.optional() })
	.openapi("FooUpdateBody");

// A read that takes input is a QUERY (RFC 10008; docs/agents/api.md): the input is a JSON body, so
// each field arrives as its own type and nothing is coerced from text.
const FooListBody = z.strictObject(FooListInput.shape).openapi("FooListBody");

const FooParams = z.object({ fooId: Foo.shape.id });

const fooResponse = (foo: Foo): z.infer<typeof FooResponse> => ({
	id: foo.id,
	name: foo.name,
	createdBy: foo.createdBy,
	createdAt: foo.createdAt.toISOString(),
	updatedAt: foo.updatedAt.toISOString(),
	archivedAt: foo.archivedAt?.toISOString() ?? null,
});

// Each operation is named after the Use case it calls and tagged with its Model; SDK methods
// and CLI commands take their names from both and their help from the summary (docs/agents/api.md).
const fooCreateRoute = createRoute({
	operationId: "fooCreate",
	summary: "Create one foo",
	tags: ["foo"],
	method: "post",
	path: "/",
	request: {
		body: {
			content: { "application/json": { schema: FooCreateBody } },
			// Without it, a request with no body or Content-Type skips validation.
			required: true,
		},
	},
	responses: {
		201: fooHttpCreatedCreate(FooResponse, "Created"),
		...httpErrorResponsesCreate(fooErrorStatus, ["FooNameTaken"]),
	},
});

const fooListRoute = createRoute({
	operationId: "fooList",
	summary: "List foos, one page at a time",
	tags: ["foo"],
	method: "query",
	path: "/",
	request: {
		body: {
			content: { "application/json": { schema: FooListBody } },
			// Without it, a request with no body or Content-Type skips validation.
			required: true,
		},
	},
	responses: { 200: fooHttpJsonCreate(FooListResponse, "A page of foos") },
	// Opt-in GET twin: a foo list holds no personal data, so its input may sit in a URL.
	"x-query-get": true,
});

const fooGetRoute = createRoute({
	operationId: "fooGet",
	summary: "Get one foo",
	tags: ["foo"],
	method: "get",
	path: "/{fooId}",
	request: { params: FooParams },
	responses: {
		200: fooHttpJsonCreate(FooResponse, "The foo"),
		...httpErrorResponsesCreate(fooErrorStatus, ["FooNotFound"]),
	},
});

const fooUpdateRoute = createRoute({
	operationId: "fooUpdate",
	summary: "Update one foo",
	tags: ["foo"],
	method: "patch",
	path: "/{fooId}",
	request: {
		body: {
			content: { "application/merge-patch+json": { schema: FooUpdateBody } },
			// Without it, a request with no body or Content-Type skips validation.
			required: true,
		},
		params: FooParams,
	},
	responses: {
		200: fooHttpJsonCreate(FooResponse, "Updated"),
		...httpErrorResponsesCreate(fooErrorStatus, [
			"FooNotFound",
			"FooNameTaken",
			"FooForbidden",
		]),
	},
});

const fooDeleteRoute = createRoute({
	operationId: "fooDelete",
	summary: "Delete one foo",
	tags: ["foo"],
	method: "delete",
	path: "/{fooId}",
	request: { params: FooParams },
	responses: {
		204: { description: "Deleted" },
		...httpErrorResponsesCreate(fooErrorStatus, [
			"FooNotFound",
			"FooForbidden",
		]),
	},
});

// Mounted at /api/v1/foos. Each route calls exactly one Use case.
export const fooRoutesCreate = (u: FooUseCases) =>
	httpRouterCreate()
		.openapi(fooCreateRoute, async (c) => {
			const result = await u.fooCreate(
				authnServerActorRequire(c),
				c.req.valid("json"),
			);
			if (!result.ok) return fooHttpErrorAnswer(c, result.error);
			return c.json(fooResponse(result.value), 201, {
				Location: fooHttpLocationCreate(c, result.value.id),
			});
		})
		.openapi(fooListRoute, async (c) => {
			const result = await u.fooList(
				authnServerActorRequire(c),
				c.req.valid("json"),
			);
			// fooList has no expected errors; the branch stays so a new one fails type-checking.
			if (!result.ok) return result.error satisfies never;
			return c.json(
				{ ...result.value, items: result.value.items.map(fooResponse) },
				200,
			);
		})
		.openapi(fooGetRoute, async (c) => {
			const result = await u.fooGet(
				authnServerActorRequire(c),
				c.req.valid("param"),
			);
			if (!result.ok) return fooHttpErrorAnswer(c, result.error);
			return c.json(fooResponse(result.value), 200);
		})
		.openapi(fooUpdateRoute, async (c) => {
			const result = await u.fooUpdate(authnServerActorRequire(c), {
				...c.req.valid("json"),
				...c.req.valid("param"),
			});
			if (!result.ok) return fooHttpErrorAnswer(c, result.error);
			return c.json(fooResponse(result.value), 200);
		})
		.openapi(fooDeleteRoute, async (c) => {
			const result = await u.fooDelete(
				authnServerActorRequire(c),
				c.req.valid("param"),
			);
			if (!result.ok) return fooHttpErrorAnswer(c, result.error);
			return c.body(null, 204);
		});
