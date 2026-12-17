import type { Actor } from "@n8io/baseline-authn";
import { httpErrorHandle, httpRouterCreate } from "@n8io/baseline-http";
import { idCreate } from "@n8io/baseline-id";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { describe, expect, it } from "vitest";
import { clockMemoryCreate } from "../../../../clock.ts";
import { connectionsOpen } from "../../../../connections.ts";
import { contextsCreate } from "../../../../contexts.ts";
import { cursorSchemaLengthMax } from "../../../../cursor-schema.ts";

const owner: Actor = { id: "user-1", kind: "user", scopes: [] };
const stranger: Actor = { id: "user-2", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

// The context's routes mounted where the Server mounts them; a test's path is relative to /api/v1/foos.
const url = (path: string) => `/api/v1/foos${path.replace(/^\/(?=\?|$)/, "")}`;

const setup = () => {
	let actor: Actor | undefined = owner;
	const app = httpRouterCreate();
	app.onError(httpErrorHandle);
	app.use(async (c, next) => {
		if (actor) c.set("actor", actor);
		await next();
	});
	const clock = clockMemoryCreate();
	const { routes, useCases } = contextsCreate({
		...connections,
		clock,
	}).fooContext;
	for (const { path, router } of routes) {
		app.route(path, router);
	}
	const send = ({
		body,
		headers,
		method = "GET",
		path,
	}: {
		body?: unknown;
		headers?: Record<string, string>;
		method?: string;
		path: string;
	}) =>
		app.request(url(path), {
			body: body === undefined ? null : JSON.stringify(body),
			headers: {
				"Content-Type":
					method === "PATCH"
						? "application/merge-patch+json"
						: "application/json",
				...headers,
			},
			method,
		});
	const create = async (name: string) =>
		(await (
			await send({ path: "/", method: "POST", body: { name } })
		).json()) as { id: string };
	return {
		app,
		clock,
		useCases,
		as: (next: Actor | undefined) => {
			actor = next;
		},
		create,
		send,
	};
};

const problem = ({
	code,
	status,
	title,
}: {
	code: string;
	status: number;
	title: string;
}) => ({
	code,
	status,
	title,
	type: `/problems/${code.replaceAll(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}`,
});

describe("POST /", () => {
	it("creates a foo and answers 201 with RFC 3339 dates", async () => {
		const { send } = setup();
		const res = await send({
			path: "/",
			method: "POST",
			body: { name: "alpha" },
		});

		expect(res.status).toBe(201);
		const body = (await res.clone().json()) as { id: string };
		expect(res.headers.get("location")).toBe(`/api/v1/foos/${body.id}`);
		expect(await res.json()).toStrictEqual({
			archivedAt: null,
			createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
			createdBy: "user-1",
			id: expect.stringMatching(/^foo_/),
			name: "alpha",
			updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
		});
	});

	it("answers a duplicate name with a 409 problem", async () => {
		const { create, send } = setup();
		await create("alpha");
		const res = await send({
			path: "/",
			method: "POST",
			body: { name: "alpha" },
		});

		expect(res.status).toBe(409);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual(
			problem({ status: 409, title: "Conflict", code: "FooNameTaken" }),
		);
	});

	it("rejects an unknown body key with 400 ValidationFailed", async () => {
		const { send } = setup();
		const res = await send({
			path: "/",
			method: "POST",
			body: { extra: 1, name: "alpha" },
		});

		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			code: "ValidationFailed",
			status: 400,
		});
	});

	it("rejects a NUL in the name with 400 ValidationFailed, on create and rename", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const created = await send({
			path: "/",
			method: "POST",
			body: { name: "a\0b" },
		});
		const renamed = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "a\0b" },
		});

		expect(created.status).toBe(400);
		expect(await created.json()).toMatchObject({ code: "ValidationFailed" });
		expect(renamed.status).toBe(400);
		expect(await renamed.json()).toMatchObject({ code: "ValidationFailed" });
	});

	it.each(["POST", "PATCH", "QUERY"])(
		"rejects %s without a body or Content-Type with 400",
		async (method) => {
			const { app, create } = setup();
			const { id } = await create("alpha");
			const path = method === "PATCH" ? `/${id}` : "/";
			const res = await app.request(url(path), { method });

			expect(res.status).toBe(400);
		},
	);

	it("answers 401 AuthnRequired without an actor", async () => {
		const { as, send } = setup();
		as(undefined);
		const res = await send({
			path: "/",
			method: "POST",
			body: { name: "alpha" },
		});

		expect(res.status).toBe(401);
		expect(await res.json()).toMatchObject({
			code: "AuthnRequired",
			status: 401,
		});
	});
});

describe("QUERY /", () => {
	const list = (send: ReturnType<typeof setup>["send"], body: unknown) =>
		send({ body, method: "QUERY", path: "/" });

	it("lists foos without a total", async () => {
		const { create, send } = setup();
		await create("alpha");
		const res = await list(send, {});

		expect(res.status).toBe(200);
		expect(await res.json()).toStrictEqual({
			items: [expect.objectContaining({ name: "alpha" })],
			nextCursor: null,
		});
	});

	it("refuses a cursor over the length max with 400, on a QUERY and a GET", async () => {
		const { send } = setup();
		const cursor = "a".repeat(cursorSchemaLengthMax + 1);
		const queried = await list(send, { cursor });
		const got = await send({
			path: sharedUrlPathCreate({ path: "/", query: { cursor } }),
		});

		expect(queried.status).toBe(400);
		expect(await queried.json()).toMatchObject({ code: "ValidationFailed" });
		expect(got.status).toBe(400);
		expect(
			(await list(send, { cursor: "a".repeat(cursorSchemaLengthMax) })).status,
		).toBe(200);
	});

	it("adds total with count: true", async () => {
		const { create, send } = setup();
		await create("alpha");
		await create("beta");
		const body = await (await list(send, { count: true })).json();

		expect(body).toMatchObject({ total: 2 });
	});

	// The body is JSON: a value of the wrong type is refused, never coerced from text.
	it.each([{ limit: 0 }, { limit: "2" }, { count: "true" }, { extra: 1 }])(
		"rejects %j with 400",
		async (body) => {
			const { send } = setup();
			const res = await list(send, body);

			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({ code: "ValidationFailed" });
		},
	);

	// httpRouterCreate answers every QUERY route as a GET too, through the same schema and handler.
	it("answers a GET with the fields in the query string as it does the QUERY", async () => {
		const { create, send } = setup();
		for (const name of ["a", "b", "c"]) await create(name);
		const queried = await list(send, {
			count: true,
			limit: 2,
			sort: ["name"],
		});
		const got = await send({ path: "/?count=true&limit=2&sort=name" });

		expect(got.status).toBe(200);
		expect(await got.json()).toStrictEqual(await queried.json());
		expect((await send({ path: "/?limit=0" })).status).toBe(400);
		expect((await send({ path: "/?count=yes" })).status).toBe(400);
	});

	// A list repeats its key in a query string: `sort=-updatedAt&sort=name` is two sorts, in order.
	it("answers a GET with a repeated sort key as it does the QUERY's list of sorts", async () => {
		const { create, send } = setup();
		for (const name of ["b", "a", "d", "c"]) await create(name);
		for (const [sort, path] of [
			[["name"], "/?limit=3&sort=name"],
			[["-name"], "/?limit=3&sort=-name"],
			[["-updatedAt", "name"], "/?limit=3&sort=-updatedAt&sort=name"],
			[["name", "-createdAt"], "/?limit=3&sort=name&sort=-createdAt"],
			[
				["-createdAt", "updatedAt", "-name"],
				"/?limit=3&sort=-createdAt&sort=updatedAt&sort=-name",
			],
		] as const) {
			const queried = await (await list(send, { limit: 3, sort })).json();
			const got = await send({ path });

			expect(got.status, path).toBe(200);
			expect(await got.json(), path).toStrictEqual(queried);
		}
	});

	it("sorts by several fields and pages through them with nextCursor", async () => {
		const { create, send } = setup();
		for (const name of ["b", "a", "d", "c", "e"]) await create(name);
		const sort = ["-updatedAt", "name"];
		const names: string[] = [];
		let cursor: string | undefined;
		for (let page = 0; page < 5; page += 1) {
			const body = (await (
				await list(send, { cursor, limit: 2, sort })
			).json()) as {
				items: { name: string }[];
				nextCursor: string | null;
			};
			names.push(...body.items.map((item) => item.name));
			if (body.nextCursor === null) break;
			cursor = body.nextCursor;
		}
		const whole = (await (await list(send, { sort })).json()) as {
			items: { name: string }[];
		};

		expect(names).toHaveLength(5);
		expect(names).toStrictEqual(whole.items.map((item) => item.name));
	});

	// A sort value is an enum member, or the request is refused before any repository runs: nothing a
	// client sends is ever read as SQL.
	const hostileSorts: [string, string[]][] = [
		["SQL after a field", ["name; DROP TABLE foo"]],
		["a subquery", ["name DESC, (SELECT pg_sleep(5))"]],
		["a condition", ["1=1"]],
		["a comment", ["name--"]],
		["an injection in the second sort", ["name", "-name' OR '1'='1"]],
		["a quoted field", ['"name"']],
		["an unknown field", ["title"]],
		["a double minus", ["--name"]],
		["a prototype key", ["__proto__"]],
		["an object method", ["-constructor"]],
		["a plus", ["+name"]],
		["another case", ["NAME"]],
		["an empty string", [""]],
		["a bare minus", ["-"]],
		["a repeated field", ["name", "name"]],
		["a field in both directions", ["name", "-name"]],
		[
			"a list longer than the fields",
			["name", "createdAt", "updatedAt", "-name"],
		],
		[
			"a list of every value",
			["name", "-name", "createdAt", "-createdAt", "updatedAt", "-updatedAt"],
		],
	];

	it.each(hostileSorts)(
		"refuses %s with 400 on a QUERY and a GET",
		async (_name, sort) => {
			const { create, send } = setup();
			await create("alpha");
			const queried = await list(send, { sort });
			const got = await send({
				path: sharedUrlPathCreate({
					path: "/",
					query: sort.map((value) => ["sort", value] as [string, string]),
				}),
			});

			expect(queried.status).toBe(400);
			expect(await queried.json()).toMatchObject({ code: "ValidationFailed" });
			expect(got.status).toBe(400);
		},
	);

	// A query string only carries text, so a value that is not a list of strings is a QUERY's alone.
	it.each([
		["the old string", "name"],
		["a number", 1],
		["null", null],
		["a boolean", true],
		["an object", { name: "asc" }],
		["a list with a number", [1]],
		["a list with null", [null]],
		["a list with an object", [{ field: "name" }]],
		["a list with a list", [["name"]]],
		["a list with a boolean", [true]],
	])("refuses %s as the sort with 400", async (_name, sort) => {
		const { send } = setup();
		const res = await list(send, { sort });

		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({ code: "ValidationFailed" });
	});

	it("refuses an empty list of sorts in a QUERY, and reads none in a query string as the default", async () => {
		const { create, send } = setup();
		await create("alpha");

		expect((await list(send, { sort: [] })).status).toBe(400);
		expect((await send({ path: "/" })).status).toBe(200);
	});

	it("refuses a sort of the wrong shape in a query string", async () => {
		const { send } = setup();

		for (const path of [
			"/?sort[]=name",
			"/?sort[0]=name",
			"/?sort=a,b",
			"/?sort=",
		]) {
			expect((await send({ path })).status, path).toBe(400);
		}
	});

	it("sorts, filters and pages with nextCursor", async () => {
		const { create, send } = setup();
		for (const name of ["a", "b", "c"]) await create(name);
		const input = { archived: false, limit: 2, sort: ["name"] };
		const first = (await (await list(send, input)).json()) as {
			items: { name: string }[];
			nextCursor: string;
		};

		expect(first.items.map((i) => i.name)).toStrictEqual(["a", "b"]);
		expect(first.nextCursor).toEqual(expect.any(String));

		const second = (await (
			await list(send, { ...input, cursor: first.nextCursor })
		).json()) as { items: { name: string }[]; nextCursor: string | null };

		expect(second.items.map((i) => i.name)).toStrictEqual(["c"]);
		expect(second.nextCursor).toBeNull();
	});
});

describe("GET /{fooId}", () => {
	it("returns the foo", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const res = await send({ path: `/${id}` });

		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ id, name: "alpha" });
	});

	it("answers a strong ETag that a second read repeats", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const first = await send({ path: `/${id}` });
		const second = await send({ path: `/${id}` });

		expect(first.headers.get("etag")).toMatch(/^"[\w-]{43}"$/);
		expect(second.headers.get("etag")).toBe(first.headers.get("etag"));
	});

	it("answers a new ETag after the scheduled archive, which sets only archivedAt", async () => {
		const { clock, create, send, useCases } = setup();
		const { id } = await create("alpha");
		const before = await send({ path: `/${id}` });
		clock.advance(31 * 86_400_000);
		await useCases.fooStaleArchive({
			id: "system",
			kind: "client",
			scopes: [],
		});
		const after = await send({ path: `/${id}` });

		expect(
			((await after.json()) as { archivedAt: string | null }).archivedAt,
		).not.toBeNull();
		expect(after.headers.get("etag")).not.toBe(before.headers.get("etag"));
	});

	it("answers 404 FooNotFound for an unknown id", async () => {
		const { send } = setup();
		const res = await send({ path: `/${idCreate("foo")}` });

		expect(res.status).toBe(404);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual(
			problem({ status: 404, title: "Not Found", code: "FooNotFound" }),
		);
	});

	it.each(["nope", "baz_0123456789abcdef"])(
		"rejects id %s with 400",
		async (id) => {
			const { send } = setup();
			const res = await send({ path: `/${id}` });

			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({ code: "ValidationFailed" });
		},
	);
});

describe("PATCH /{fooId}", () => {
	it("renames the foo", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const res = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "beta" },
		});

		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ id, name: "beta" });
	});

	it("answers the new ETag, which a GET repeats", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const before = (await send({ path: `/${id}` })).headers.get("etag");
		const res = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "beta" },
		});

		expect(res.headers.get("etag")).not.toBe(before);
		expect((await send({ path: `/${id}` })).headers.get("etag")).toBe(
			res.headers.get("etag"),
		);
	});

	it("renames when If-Match lists the current ETag among others", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const etag = (await send({ path: `/${id}` })).headers.get("etag");
		const res = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "beta" },
			headers: { "If-Match": `"other", ${etag}` },
		});

		expect(res.status).toBe(200);
	});

	it("answers 412 FooPreconditionFailed for a stale If-Match, and keeps the name", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const stale = (await send({ path: `/${id}` })).headers.get("etag");
		await send({ path: `/${id}`, method: "PATCH", body: { name: "beta" } });
		const res = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "gamma" },
			headers: { "If-Match": stale ?? "" },
		});

		expect(res.status).toBe(412);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual(
			problem({
				status: 412,
				title: "Precondition Failed",
				code: "FooPreconditionFailed",
			}),
		);
		expect(await (await send({ path: `/${id}` })).json()).toMatchObject({
			name: "beta",
		});
	});

	it("answers 412 for a weak ETag, which never matches a strong comparison", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const etag = (await send({ path: `/${id}` })).headers.get("etag");
		const res = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "beta" },
			headers: { "If-Match": `W/${etag}` },
		});

		expect(res.status).toBe(412);
	});

	it("answers 404 FooNotFound", async () => {
		const { send } = setup();
		const res = await send({
			path: `/${idCreate("foo")}`,
			method: "PATCH",
			body: { name: "beta" },
		});

		expect(res.status).toBe(404);
		expect(await res.json()).toStrictEqual(
			problem({ status: 404, title: "Not Found", code: "FooNotFound" }),
		);
	});

	it("answers 409 FooNameTaken", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		await create("beta");
		const res = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "beta" },
		});

		expect(res.status).toBe(409);
		expect(await res.json()).toStrictEqual(
			problem({ status: 409, title: "Conflict", code: "FooNameTaken" }),
		);
	});

	it("answers 403 FooForbidden for a stranger", async () => {
		const { as, create, send } = setup();
		const { id } = await create("alpha");
		as(stranger);
		const res = await send({
			path: `/${id}`,
			method: "PATCH",
			body: { name: "beta" },
		});

		expect(res.status).toBe(403);
		expect(await res.json()).toStrictEqual(
			problem({ status: 403, title: "Forbidden", code: "FooForbidden" }),
		);
	});
});

describe("DELETE /{fooId}", () => {
	it("deletes the foo and answers 204 with no body", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const res = await send({ path: `/${id}`, method: "DELETE" });

		expect(res.status).toBe(204);
		expect(await res.text()).toBe("");
		expect((await send({ path: `/${id}` })).status).toBe(404);
	});

	it("deletes when If-Match is *", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const res = await send({
			path: `/${id}`,
			method: "DELETE",
			headers: { "If-Match": "*" },
		});

		expect(res.status).toBe(204);
	});

	it("answers 412 FooPreconditionFailed for a stale If-Match, and keeps the foo", async () => {
		const { create, send } = setup();
		const { id } = await create("alpha");
		const res = await send({
			path: `/${id}`,
			method: "DELETE",
			headers: { "If-Match": '"stale"' },
		});

		expect(res.status).toBe(412);
		expect(await res.json()).toStrictEqual(
			problem({
				status: 412,
				title: "Precondition Failed",
				code: "FooPreconditionFailed",
			}),
		);
		expect((await send({ path: `/${id}` })).status).toBe(200);
	});

	it("answers 404 FooNotFound", async () => {
		const { send } = setup();
		const res = await send({ path: `/${idCreate("foo")}`, method: "DELETE" });

		expect(res.status).toBe(404);
		expect(await res.json()).toStrictEqual(
			problem({ status: 404, title: "Not Found", code: "FooNotFound" }),
		);
	});

	it("answers 403 FooForbidden for a stranger", async () => {
		const { as, create, send } = setup();
		const { id } = await create("alpha");
		as(stranger);
		const res = await send({ path: `/${id}`, method: "DELETE" });

		expect(res.status).toBe(403);
		expect(await res.json()).toStrictEqual(
			problem({ status: 403, title: "Forbidden", code: "FooForbidden" }),
		);
	});
});
