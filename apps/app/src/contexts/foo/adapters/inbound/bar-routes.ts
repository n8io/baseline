import { createRoute, z } from "@hono/zod-openapi";
import { authnServerActorRequire } from "@n8io/baseline-authn-server";
import {
	httpErrorResponsesCreate,
	httpRouterCreate,
} from "@n8io/baseline-http";
import type { FooUseCases } from "../../application/foo-use-cases.ts";
import { Bar, BarListInput } from "../../domain/bar.ts";
import { Foo } from "../../domain/foo.ts";
import { fooErrorStatus } from "../../foo-error-status.ts";
import {
	fooHttpCreatedCreate,
	fooHttpErrorAnswer,
	fooHttpJsonCreate,
	fooHttpLocationCreate,
} from "./foo-http.ts";

// The API's own schemas: Model schemas carry no OpenAPI metadata. Dates go out as RFC 3339 UTC strings.
const BarResponse = z
	.object({
		id: Bar.shape.id,
		fooId: Foo.shape.id,
		text: z.string(),
		createdBy: z.string(),
		createdAt: z.iso.datetime(),
	})
	.openapi("BarResponse");

const BarListResponse = z
	.object({ items: z.array(BarResponse), nextCursor: z.string().nullable() })
	.openapi("BarListResponse");

const BarCreateBody = z
	.strictObject({ text: Bar.shape.text })
	.openapi("BarCreateBody");

const BarParams = z.object({ fooId: Foo.shape.id });

// A read that takes input is a QUERY: a JSON body, so nothing is coerced from text. The Foo comes
// from the path.
const BarListBody = z
	.strictObject({
		limit: BarListInput.shape.limit,
		cursor: BarListInput.shape.cursor,
	})
	.openapi("BarListBody");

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
		201: fooHttpCreatedCreate(BarResponse, "Created"),
		...httpErrorResponsesCreate(fooErrorStatus, [
			"FooNotFound",
			"FooForbidden",
			"BarCap",
		]),
	},
});

const barListRoute = createRoute({
	operationId: "barList",
	summary: "List one foo's bars, oldest first, one page at a time",
	tags: ["bar"],
	method: "query",
	path: "/{fooId}/bars",
	request: {
		body: {
			content: { "application/json": { schema: BarListBody } },
			// Without it, a request with no body or Content-Type skips validation.
			required: true,
		},
		params: BarParams,
	},
	responses: {
		200: fooHttpJsonCreate(BarListResponse, "A page of the foo's bars"),
		...httpErrorResponsesCreate(fooErrorStatus, ["FooNotFound"]),
	},
	// Opt-in GET twin: a bar list holds no personal data, so its input may sit in a URL.
	"x-query-get": true,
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
			return c.json(barResponse(result.value), 201, {
				Location: fooHttpLocationCreate(c, result.value.id),
			});
		})
		.openapi(barListRoute, async (c) => {
			const result = await u.barList(authnServerActorRequire(c), {
				...c.req.valid("json"),
				...c.req.valid("param"),
			});
			if (!result.ok) return fooHttpErrorAnswer(c, result.error);
			return c.json(
				{ ...result.value, items: result.value.items.map(barResponse) },
				200,
			);
		});
