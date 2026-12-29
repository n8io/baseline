import { createRoute, z } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import { httpErrorHandle, httpRouterCreate } from "./index.ts";

const canary = "canary@example.com";

const FooCreateBody = z.strictObject({
	email: z.email(),
	name: z.string().min(3),
	"a/b~c": z.number().optional(),
	tags: z.array(z.string()).optional(),
});

const fooCreateRoute = createRoute({
	method: "post",
	path: "/foos",
	request: {
		body: { content: { "application/json": { schema: FooCreateBody } } },
	},
	responses: { 201: { description: "Created" } },
});

const appCreate = () => {
	const app = httpRouterCreate().openapi(fooCreateRoute, (c) =>
		c.body(null, 201),
	);
	app.onError(httpErrorHandle);
	return app;
};

const post = (body: string) =>
	appCreate().request("/foos", {
		body,
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});

describe("httpRouterCreate", () => {
	it("passes a valid body through to the handler", async () => {
		const res = await post(
			JSON.stringify({ email: "a@example.com", name: "Alpha" }),
		);

		expect(res.status).toBe(201);
	});

	it("answers 400 ValidationFailed with a JSON Pointer and Zod's message per issue", async () => {
		const res = await post(
			JSON.stringify({
				email: canary.replace("@", ""),
				"a/b~c": "x",
				name: "ab",
				tags: [7],
			}),
		);

		expect(res.status).toBe(400);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual({
			code: "ValidationFailed",
			errors: [
				{ detail: "Invalid email address", pointer: "/email" },
				{
					detail: "Too small: expected string to have >=3 characters",
					pointer: "/name",
				},
				{
					detail: "Invalid input: expected number, received string",
					pointer: "/a~1b~0c",
				},
				{
					detail: "Invalid input: expected string, received number",
					pointer: "/tags/0",
				},
			],
			status: 400,
			title: "Bad Request",
			type: "urn:baseline:problem:validation-failed",
		});
	});

	it("never echoes the input, including unrecognized key names", async () => {
		const res = await post(
			JSON.stringify({
				email: canary,
				name: canary.slice(0, 2),
				[canary]: canary,
			}),
		);
		const text = await res.text();

		expect(res.status).toBe(400);
		expect(text).not.toContain(canary);
		expect(text).not.toContain(canary.slice(0, 2));
		expect(JSON.parse(text)).toMatchObject({
			errors: [
				{
					detail: "Too small: expected string to have >=3 characters",
					pointer: "/name",
				},
				{ detail: "Unrecognized key", pointer: "" },
			],
		});
	});

	it("answers a body that is not JSON with 400 ValidationFailed", async () => {
		const res = await post(`{"name": "${canary}"`);

		expect(res.status).toBe(400);
		expect(await res.json()).toStrictEqual({
			code: "ValidationFailed",
			status: 400,
			title: "Bad Request",
			type: "urn:baseline:problem:validation-failed",
		});
	});

	it("answers a body with the wrong Content-Type with 415 UnsupportedMediaType", async () => {
		const res = await appCreate().request("/foos", {
			body: JSON.stringify({ email: canary, name: "Alpha" }),
			headers: { "Content-Type": "text/plain" },
			method: "POST",
		});

		expect(res.status).toBe(415);
		expect(await res.json()).toStrictEqual({
			code: "UnsupportedMediaType",
			status: 415,
			title: "Unsupported Media Type",
			type: "about:blank",
		});
	});
});

describe("Zod 4 issues", () => {
	it("leave the input out unless reportInput is set", () => {
		const schema = z.object({ email: z.email(), name: z.string().min(3) });
		const input = { email: "not-an-email", name: "ab" };
		const issues = schema.safeParse(input).error?.issues ?? [];
		const reported =
			schema.safeParse(input, { reportInput: true }).error?.issues ?? [];

		expect(issues).toHaveLength(2);
		for (const issue of issues) expect(issue).not.toHaveProperty("input");
		expect(reported.map((issue) => issue.input)).toStrictEqual([
			"not-an-email",
			"ab",
		]);
	});
});

// RFC 10008 section 2: a QUERY's content and media type are the query, so one without a media type
// fails with 400, and one whose media type is not JSON fails with 415.
describe("httpRouterCreate on a QUERY", () => {
	const fooListRoute = createRoute({
		method: "query",
		path: "/foos",
		request: {
			body: {
				content: {
					"application/json": {
						schema: z.strictObject({ limit: z.number().optional() }),
					},
				},
				required: true,
			},
		},
		responses: { 200: { description: "A page" } },
	});
	const query = (init: RequestInit) => {
		const app = httpRouterCreate()
			.openapi(fooListRoute, (c) => c.json(c.req.valid("json"), 200))
			.openapi(fooCreateRoute, (c) => c.body(null, 201));
		app.onError(httpErrorHandle);
		return app.request("/foos", { method: "QUERY", ...init });
	};

	it.each(["application/json", "application/json; charset=utf-8"])(
		"passes a body sent as %s to the handler",
		async (type) => {
			const res = await query({
				body: JSON.stringify({ limit: 2 }),
				headers: { "Content-Type": type },
			});

			expect(res.status).toBe(200);
			expect(await res.json()).toEqual({ limit: 2 });
		},
	);

	it("answers 400 ValidationFailed without a Content-Type, even when every field is optional", async () => {
		const res = await query({});

		expect(res.status).toBe(400);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json");
		expect(await res.json()).toMatchObject({ code: "ValidationFailed" });
	});

	it.each([
		"text/plain",
		"application/x-www-form-urlencoded",
		"application/jsonpath",
	])("answers 415 UnsupportedMediaType to a body sent as %s", async (type) => {
		const res = await query({
			body: "limit=2",
			headers: { "Content-Type": type },
		});

		expect(res.status).toBe(415);
		expect(await res.json()).toMatchObject({ code: "UnsupportedMediaType" });
	});

	it("runs the middleware registered before the route first, and answers 404 off the route", async () => {
		const app = httpRouterCreate();
		app.use("/foos", async (c, next) => {
			if (c.req.header("Authorization") === undefined) {
				return c.body(null, 401);
			}
			return next();
		});
		app.openapi(fooListRoute, (c) => c.json(c.req.valid("json"), 200));
		app.onError(httpErrorHandle);

		expect((await app.request("/foos", { method: "QUERY" })).status).toBe(401);
		expect((await app.request("/nowhere", { method: "QUERY" })).status).toBe(
			404,
		);
	});

	it("runs the route's own middleware after the Content-Type check, for a QUERY and its GET", async () => {
		const seen: string[] = [];
		const app = httpRouterCreate().openapi(
			{
				...fooListRoute,
				"x-query-get": true,
				middleware: async (c, next) => {
					seen.push(c.req.method);
					await next();
				},
			},
			(c) => c.json(c.req.valid("json"), 200),
		);
		app.onError(httpErrorHandle);

		expect((await app.request("/foos", { method: "QUERY" })).status).toBe(400);
		expect(seen).toEqual([]);
		await app.request("/foos", {
			body: "{}",
			headers: { "Content-Type": "application/json" },
			method: "QUERY",
		});
		expect((await app.request("/foos?limit=2")).status).toBe(200);
		expect(seen).toEqual(["QUERY", "GET"]);
	});

	it("leaves every other method's Content-Type to its route", async () => {
		const app = appCreate();
		const res = await app.request("/foos", { method: "POST" });

		expect(res.status).not.toBe(415);
	});
});

describe("httpRouterCreate answering a PATCH", () => {
	const fooUpdateRoute = createRoute({
		method: "patch",
		path: "/foos",
		request: {
			body: {
				content: {
					"application/merge-patch+json": {
						schema: z.strictObject({ name: z.string().optional() }),
					},
				},
				required: true,
			},
		},
		responses: { 200: { description: "Updated" } },
	});
	const patch = (init: RequestInit) => {
		const app = httpRouterCreate().openapi(fooUpdateRoute, (c) =>
			c.json(c.req.valid("json"), 200),
		);
		app.onError(httpErrorHandle);
		return app.request("/foos", { method: "PATCH", ...init });
	};

	it("passes a merge patch to the handler, an empty one included", async () => {
		const res = await patch({
			body: "{}",
			headers: { "Content-Type": "application/merge-patch+json" },
		});

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({});
	});

	it("answers 400 ValidationFailed without a Content-Type, even when every field is optional", async () => {
		const res = await patch({});

		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({ code: "ValidationFailed" });
	});

	it("answers 415 UnsupportedMediaType to a body sent as text/plain", async () => {
		const res = await patch({
			body: "{}",
			headers: { "Content-Type": "text/plain" },
		});

		expect(res.status).toBe(415);
	});
});

describe("httpRouterCreate answering a QUERY route as a GET", () => {
	const FooListBody = z.strictObject({
		archived: z.boolean().default(false),
		limit: z.number().int().min(1).max(100).default(50),
		tag: z.array(z.string()).default([]),
	});
	const routeCreate = (extra: object = {}, schema: z.ZodType = FooListBody) =>
		createRoute({
			method: "query",
			path: "/accounts/{accountId}/foos",
			request: {
				body: { content: { "application/json": { schema } }, required: true },
				params: z.object({ accountId: z.string().min(3) }),
			},
			responses: { 200: { description: "A page" } },
			"x-query-get": true,
			...extra,
		});
	const appCreate = (route = routeCreate()) => {
		const app = httpRouterCreate().openapi(route, (c) =>
			c.json(Object.assign({}, c.req.valid("json"), c.req.valid("param")), 200),
		);
		app.onError(httpErrorHandle);
		return app;
	};

	it("gives the handler the same input from a query string as from a body", async () => {
		const app = appCreate();
		const queried = await app.request("/accounts/acme/foos", {
			body: JSON.stringify({ archived: true, limit: 2, tag: ["a", "b"] }),
			headers: { "Content-Type": "application/json" },
			method: "QUERY",
		});
		const got = await app.request(
			"/accounts/acme/foos?archived=true&limit=2&tag=a&tag=b",
		);

		expect(got.status).toBe(200);
		expect(await got.json()).toStrictEqual({
			accountId: "acme",
			archived: true,
			limit: 2,
			tag: ["a", "b"],
		});
		expect(await queried.json()).toStrictEqual({
			accountId: "acme",
			archived: true,
			limit: 2,
			tag: ["a", "b"],
		});
	});

	it("applies the schema's defaults to a GET with no query string, and takes a list sent once", async () => {
		const app = appCreate();

		expect(await (await app.request("/accounts/acme/foos")).json()).toEqual({
			accountId: "acme",
			archived: false,
			limit: 50,
			tag: [],
		});
		expect(
			await (await app.request("/accounts/acme/foos?tag=a")).json(),
		).toMatchObject({ tag: ["a"] });
	});

	it.each([
		["limit=0", "/limit"],
		["limit=abc", "/limit"],
		["archived=yes", "/archived"],
		["limit=1&limit=2", "/limit"],
		["extra=1", ""],
	])(
		"answers a GET with ?%s with the 400 a QUERY gives, pointing at %j",
		async (search, pointer) => {
			const url = new URL("/accounts/acme/foos", "http://localhost");
			url.search = search;
			const res = await appCreate().request(url);

			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({
				code: "ValidationFailed",
				errors: [{ pointer }],
			});
		},
	);

	it("checks the path of a GET as it does a QUERY's", async () => {
		const res = await appCreate().request("/accounts/ab/foos");

		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			errors: [{ pointer: "/accountId" }],
		});
	});

	it("documents the QUERY only", () => {
		const document = appCreate().getOpenAPI31Document({
			info: { title: "t", version: "1" },
			openapi: "3.2.0",
		});

		expect(
			Object.keys(document.paths?.["/accounts/{accountId}/foos"] ?? {}),
		).toEqual(["query"]);
	});

	it.each([
		["does not set x-query-get", routeCreate({ "x-query-get": undefined })],
		["sets x-query-get: false", routeCreate({ "x-query-get": false })],
	])("answers no GET for a route that %s", async (_, route) => {
		const app = appCreate(route);
		const queried = await app.request("/accounts/acme/foos", {
			body: "{}",
			headers: { "Content-Type": "application/json" },
			method: "QUERY",
		});

		expect(queried.status).toBe(200);
		expect((await app.request("/accounts/acme/foos")).status).toBe(404);
	});

	it.each([
		["a nested object", z.object({ a: z.string() }).optional()],
		["a mixed union", z.union([z.string(), z.number()])],
		["a coerced date", z.coerce.date()],
	])(
		"throws, naming the route and the field, when x-query-get meets %s",
		(_, filter) => {
			const route = routeCreate(
				{},
				z.strictObject({ limit: z.number().optional(), filter }),
			);
			const register = () => appCreate(route);

			expect(register).toThrow(TypeError);
			expect(register).toThrow(
				/QUERY \/accounts\/\{accountId\}\/foos .*"filter"/,
			);
		},
	);

	it("answers a GET for a route with nullable and optional list fields", async () => {
		const app = appCreate(
			routeCreate(
				{},
				z.strictObject({
					id: z.array(z.string()).nullable(),
					tag: z.array(z.string()).nullable().optional(),
				}),
			),
		);
		const res = await app.request("/accounts/acme/foos?id=a&tag=b");

		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ id: ["a"], tag: ["b"] });
	});

	it.each([
		[
			"a union of objects",
			z.union([z.object({ a: z.string() }), z.object({ b: z.string() })]),
		],
		["a record", z.record(z.string(), z.string())],
		["a list", z.array(z.string())],
	])(
		"throws, naming the route, when x-query-get meets a body that is %s",
		(_, schema) => {
			const register = () => appCreate(routeCreate({}, schema));

			expect(register).toThrow(TypeError);
			expect(register).toThrow(
				/QUERY \/accounts\/\{accountId\}\/foos .*not an object schema/,
			);
		},
	);

	it("adds no GET to a route of another method, or to a QUERY whose body is not JSON", async () => {
		const app = httpRouterCreate()
			.openapi(fooCreateRoute, (c) => c.body(null, 201))
			.openapi(
				createRoute({
					method: "query",
					path: "/texts",
					request: {
						body: { content: { "text/plain": { schema: z.string() } } },
					},
					responses: { 200: { description: "ok" } },
				}),
				(c) => c.body(null, 200),
			);

		expect((await app.request("/foos")).status).toBe(404);
		expect((await app.request("/texts")).status).toBe(404);
	});

	it("adds no GET to a QUERY route with no request, or with one that has no body", async () => {
		const app = httpRouterCreate()
			.openapi(
				createRoute({
					method: "query",
					path: "/bare",
					responses: { 200: { description: "ok" } },
				}),
				(c) => c.body(null, 200),
			)
			.openapi(
				createRoute({
					method: "query",
					path: "/bare/{bareId}",
					request: { params: z.object({ bareId: z.string() }) },
					responses: { 200: { description: "ok" } },
				}),
				(c) => c.body(null, 200),
			);

		expect((await app.request("/bare")).status).toBe(404);
		expect((await app.request("/bare/1")).status).toBe(404);
	});

	it("adds no GET to a QUERY route that declares a query schema of its own", async () => {
		const app = appCreate(
			createRoute({
				method: "query",
				path: "/accounts/{accountId}/foos",
				request: {
					body: {
						content: { "application/json": { schema: FooListBody } },
						required: true,
					},
					params: z.object({ accountId: z.string().min(3) }),
					query: z.object({ view: z.string().optional() }),
				},
				responses: { 200: { description: "A page" } },
				"x-query-get": true,
			}),
		);

		expect((await app.request("/accounts/acme/foos")).status).toBe(404);
	});

	it("answers a GET only for a route that sets x-query-get: true", async () => {
		const app = appCreate(routeCreate());

		expect((await app.request("/accounts/acme/foos")).status).toBe(200);
	});
});
