import { createRoute, z } from "@hono/zod-openapi";
import { authnServerActorRequire } from "@n8io/baseline-authn-server";
import {
	httpErrorResponsesCreate,
	httpRouterCreate,
} from "@n8io/baseline-http";
import type { FooUseCases } from "../../application/foo-use-cases.ts";
import { Bar, BarListInput, barListLimit } from "../../domain/bar.ts";
import { Foo } from "../../domain/foo.ts";
import { fooErrorStatus } from "../../foo-error-status.ts";
import { fooHttpErrorAnswer, fooHttpJsonCreate } from "./foo-http.ts";

// The API's own schemas: Model schemas carry no OpenAPI metadata. Dates go out as RFC 3339 UTC strings.
export const BarResponse = z
	.object({
		id: Bar.shape.id,
		fooId: Foo.shape.id,
		text: z.string(),
		createdBy: z.string(),
		createdAt: z.iso.datetime(),
	})
	.openapi("BarResponse");

export const BarListResponse = z
	.object({ items: z.array(BarResponse), nextCursor: z.string().nullable() })
	.openapi("BarListResponse");

export const BarCreateBody = z
	.strictObject({ text: Bar.shape.text })
	.openapi("BarCreateBody");

const BarParams = z.object({ fooId: Foo.shape.id });

// Query strings arrive as text, so the limit is coerced; its bounds are the Model's.
export const BarListQuery = z.object({
	limit: z.coerce
		.number()
		.int()
		.min(barListLimit.min)
		.max(barListLimit.max)
		.default(barListLimit.default),
	cursor: BarListInput.shape.cursor,
});

const barResponse = (bar: Bar): z.infer<typeof BarResponse> => ({
	id: bar.id,
	fooId: bar.fooId,
	text: bar.text,
	createdBy: bar.createdBy,
	createdAt: bar.createdAt.toISOString(),
});

// A Bar is reached through its Foo: /api/v1/foos/{fooId}/bars.
const barCreateRoute = createRoute({
	operationId: "barCreate",
	summary: "Create one bar under a foo",
	tags: ["bar"],
	method: "post",
	path: "/{fooId}/bars",
	request: {
		body: {
			content: { "application/json": { schema: BarCreateBody } },
			// Without it, a request with no body or Content-Type skips validation.
			required: true,
		},
		params: BarParams,
	},
	responses: {
		201: fooHttpJsonCreate(BarResponse, "Created"),
		...httpErrorResponsesCreate(fooErrorStatus, [
			"FooNotFound",
			"FooForbidden",
			"FooBarCap",
		]),
	},
});

const barListRoute = createRoute({
	operationId: "barList",
	summary: "List one foo's bars, oldest first, one page at a time",
	tags: ["bar"],
	method: "get",
	path: "/{fooId}/bars",
	request: { params: BarParams, query: BarListQuery },
	responses: {
		200: fooHttpJsonCreate(BarListResponse, "A page of the foo's bars"),
		...httpErrorResponsesCreate(fooErrorStatus, ["FooNotFound"]),
	},
});

// Mounted at /api/v1/foos beside fooRoutesCreate. Each route calls exactly one Use case.
export const barRoutesCreate = (u: FooUseCases) =>
	httpRouterCreate()
		.openapi(barCreateRoute, async (c) => {
			const result = await u.barCreate(authnServerActorRequire(c), {
				...c.req.valid("json"),
				...c.req.valid("param"),
			});
			if (!result.ok) return fooHttpErrorAnswer(c, result.error);
			return c.json(barResponse(result.value), 201);
		})
		.openapi(barListRoute, async (c) => {
			const result = await u.barList(authnServerActorRequire(c), {
				...c.req.valid("query"),
				...c.req.valid("param"),
			});
			if (!result.ok) return fooHttpErrorAnswer(c, result.error);
			return c.json(
				{ ...result.value, items: result.value.items.map(barResponse) },
				200,
			);
		});
