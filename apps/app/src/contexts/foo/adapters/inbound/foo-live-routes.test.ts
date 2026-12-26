import type { Actor } from "@n8io/baseline-authn";
import { httpErrorHandle, httpRouterCreate } from "@n8io/baseline-http";
import { idCreate } from "@n8io/baseline-id";
import { liveHubMemoryCreate } from "@n8io/baseline-live";
import { liveTestSseRead } from "@n8io/baseline-live/testing";
import { queueTestConsumerRun } from "@n8io/baseline-queue/testing";
import { afterEach, describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../../connections.ts";
import { contextsCreate } from "../../../../contexts.ts";
import { fooInput, fooInputOther } from "../../testing/foo-input.ts";

const owner: Actor = { id: "user-1", kind: "user", scopes: [] };

const connections = await connectionsOpen({ role: "publisher" });

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
	await Promise.all(closers.splice(0).map((close) => close()));
});

const setup = (
	options: { actor?: Actor; expiresAt?: number } = { actor: owner },
) => {
	const liveHub = liveHubMemoryCreate();
	closers.push(() => liveHub.close());
	const { handlers, routes, useCases } = contextsCreate({
		...connections,
		liveHub,
	}).fooContext;
	const app = httpRouterCreate();
	app.onError(httpErrorHandle);
	app.use(async (c, next) => {
		c.set("actor", options.actor);
		c.set("authnExpiresAt", options.expiresAt);
		await next();
	});
	// Mounted where the Server mounts them.
	for (const { path, router } of routes) app.route(path, router);
	// The Worker's live handler for a foo's update, run by hand.
	const updatedSend = async (fooId: string) => {
		const consumer = handlers.find(
			(c) => c.queueName === "foo.foo-updated-live",
		);
		if (!consumer) throw new Error("no live handler");
		await queueTestConsumerRun({ consumer, data: { fooId } });
	};
	return { app, updatedSend, useCases };
};

const sseRead = (response: Response) => {
	const sse = liveTestSseRead({ response });
	closers.push(() => sse.cancel());
	return sse;
};

describe("GET /live/foo/:fooId", () => {
	it("sends ready, then a live update when the foo is updated", async () => {
		const { app, updatedSend, useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		const fooId = created.value.id;

		const res = await app.request(`/live/foo/${fooId}`);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
		const sse = sseRead(res);
		await sse.until("event: ready");
		// Without a token expiry the stream stays open past its first moments.
		await new Promise((resolve) => setTimeout(resolve, 50));

		const updated = await useCases.fooUpdate(owner, {
			fooId,
			...fooInputOther,
		});
		expect(updated.ok).toBe(true);
		await updatedSend(fooId);
		expect(await sse.until("foo.updated")).toContain(
			`data: ${JSON.stringify({ id: fooId, type: "foo.updated" })}`,
		);
	});

	it("continues the stream's ids after the Last-Event-ID header", async () => {
		const { app, useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;

		const res = await app.request(`/live/foo/${created.value.id}`, {
			headers: { "Last-Event-ID": "41" },
		});

		expect(await sseRead(res).until("event: ready")).toContain(
			"id: 42\nevent: ready",
		);
	});

	it("closes at the token expiry with a retry", async () => {
		const { app, useCases } = setup({
			actor: owner,
			expiresAt: Date.now() - 1,
		});
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;

		const res = await app.request(`/live/foo/${created.value.id}`);
		// No ready text is awaited: the stream must end by itself.
		expect(await sseRead(res).end()).toMatch(/retry: \d+/);
	});

	it("answers 429 RateLimited to a sixth open stream for one Actor", async () => {
		const { app, useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		const path = `/live/foo/${created.value.id}`;
		for (let open = 0; open < 5; open += 1) {
			const res = await app.request(path);
			expect(res.status).toBe(200);
			sseRead(res);
		}

		const res = await app.request(path);

		expect(res.status).toBe(429);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual({
			code: "RateLimited",
			status: 429,
			title: "Too Many Requests",
			type: "urn:baseline:problem:rate-limited",
		});
	});

	it("answers a foo that does not exist with a 404 problem", async () => {
		const { app } = setup();
		const res = await app.request(`/live/foo/${idCreate("foo")}`);
		expect(res.status).toBe(404);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(await res.json()).toStrictEqual({
			code: "FooNotFound",
			status: 404,
			title: "Not Found",
			type: "urn:baseline:problem:foo-not-found",
		});
	});

	it("answers a malformed id with a 404 problem", async () => {
		const { app } = setup();
		const res = await app.request("/live/foo/not-a-foo-id");
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({ code: "FooNotFound" });
	});

	it("answers 401 without an actor", async () => {
		const { app } = setup({});
		const res = await app.request(`/live/foo/${idCreate("foo")}`);
		expect(res.status).toBe(401);
	});
});
