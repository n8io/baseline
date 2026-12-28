import type { Actor } from "@n8io/baseline-authn";
import { httpErrorHandle, httpRouterCreate } from "@n8io/baseline-http";
import { idCreate } from "@n8io/baseline-id";
import { describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../../connections.ts";
import { contextsCreate } from "../../../../contexts.ts";
import { cursorSchemaLengthMax } from "../../../../cursor-schema.ts";
import { fooInput } from "../../testing/foo-input.ts";

const owner: Actor = { id: "user-1", kind: "user", scopes: [] };
const stranger: Actor = { id: "user-2", kind: "user", scopes: [] };

const connections = await connectionsOpen({ role: "publisher" });

// The context's routes mounted where the Server mounts them; a test's path is relative to /api/v1/foos.
const setup = async () => {
	const { routes, useCases } = contextsCreate(connections).fooContext;
	const foo = await useCases.fooCreate(owner, fooInput);
	if (!foo.ok) throw foo.error;
	let actor: Actor = owner;
	const app = httpRouterCreate();
	app.onError(httpErrorHandle);
	app.use(async (c, next) => {
		c.set("actor", actor);
		await next();
	});
	for (const { path, router } of routes) app.route(path, router);
	const request = (method: string) => (path: string, body: unknown) =>
		app.request(`/api/v1/foos${path}`, {
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
			method,
		});
	return {
		as: (next: Actor) => {
			actor = next;
		},
		fooId: foo.value.id,
		list: request("QUERY"),
		send: request("POST"),
	};
};

describe("POST /{fooId}/bars", () => {
	it("adds a bar and answers 201 with an RFC 3339 date", async () => {
		const { fooId, send } = await setup();
		const res = await send(`/${fooId}/bars`, { text: "first" });

		expect(res.status).toBe(201);
		expect(res.headers.get("location")).toBe(
			`/api/v1/foos/${fooId}/bars/${(await res.clone().json()).id}`,
		);
		expect(await res.json()).toEqual({
			createdAt: expect.stringMatching(/Z$/),
			createdBy: owner.id,
			fooId,
			id: expect.stringMatching(/^bar_/),
			text: "first",
		});
	});

	it("answers 404 to a stranger", async () => {
		const { as, fooId, send } = await setup();
		as(stranger);

		expect((await send(`/${fooId}/bars`, { text: "first" })).status).toBe(404);
	});

	it("answers 403 to a reader without write", async () => {
		const { as, fooId, send } = await setup();
		as({ ...stranger, scopes: ["foo:read"] });

		expect((await send(`/${fooId}/bars`, { text: "first" })).status).toBe(403);
	});

	it("answers 400 for a NUL in the text", async () => {
		const { fooId, send } = await setup();

		expect((await send(`/${fooId}/bars`, { text: "a\0b" })).status).toBe(400);
	});

	it("answers 404 for a foo that does not exist, and 400 for no text", async () => {
		const { fooId, send } = await setup();

		expect(
			(await send(`/${idCreate("foo")}/bars`, { text: "first" })).status,
		).toBe(404);
		expect((await send(`/${fooId}/bars`, {})).status).toBe(400);
	});
});

describe("QUERY /{fooId}/bars", () => {
	it("lists the foo's bars", async () => {
		const { fooId, list, send } = await setup();
		await send(`/${fooId}/bars`, { text: "first" });

		const res = await list(`/${fooId}/bars`, {});

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			items: [expect.objectContaining({ fooId, text: "first" })],
			nextCursor: null,
		});
	});

	it("pages with limit and cursor, and answers 400 over the limit max", async () => {
		const { fooId, list, send } = await setup();
		for (const text of ["a", "b", "c"]) {
			await send(`/${fooId}/bars`, { text });
		}

		const first = await (await list(`/${fooId}/bars`, { limit: 2 })).json();
		const second = await (
			await list(`/${fooId}/bars`, { cursor: first.nextCursor, limit: 2 })
		).json();

		expect(first.items).toHaveLength(2);
		expect(first.nextCursor).toEqual(expect.any(String));
		expect(second.items).toHaveLength(1);
		expect(second.nextCursor).toBeNull();
		expect(
			[...first.items, ...second.items].map((bar) => bar.text).toSorted(),
		).toEqual(["a", "b", "c"]);
		expect((await list(`/${fooId}/bars`, { limit: 101 })).status).toBe(400);
		expect((await list(`/${fooId}/bars`, { limit: 0 })).status).toBe(400);
		// The body is JSON, so a number sent as text is refused, not coerced.
		expect((await list(`/${fooId}/bars`, { limit: "2" })).status).toBe(400);
	});

	it("answers 400 for a cursor over the length max", async () => {
		const { fooId, list } = await setup();

		expect(
			(
				await list(`/${fooId}/bars`, {
					cursor: "a".repeat(cursorSchemaLengthMax + 1),
				})
			).status,
		).toBe(400);
	});

	it("answers 404 for a foo that does not exist", async () => {
		const { list } = await setup();

		expect((await list(`/${idCreate("foo")}/bars`, {})).status).toBe(404);
	});
});
