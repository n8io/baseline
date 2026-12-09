import { liveTestSseRead } from "@n8io/baseline-live/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "./integration-database.ts";
import { integrationSignIn } from "./integration-sign-in.ts";
import {
	type ProductionServer,
	productionServerStart,
	productionServerWorkerStart,
} from "./production-server.ts";

const servers: ProductionServer[] = [];
let worker: AsyncDisposable | undefined;
let drop: () => Promise<void>;

beforeAll(async () => {
	const database = await integrationDatabaseCreate();
	drop = database.drop;
	const options = {
		databaseUrl: database.databaseUrl,
	};
	// The live update is an Event handler: a Worker sends it once the change commits. All three start
	// together: one after another, their boots add up to most of the hook's time limit.
	const [first, second, working] = await Promise.allSettled([
		productionServerStart(options),
		productionServerStart(options),
		productionServerWorkerStart(options),
	]);
	// Kept before any throw, so afterAll stops whatever did start.
	if (working.status === "fulfilled") worker = working.value;
	for (const result of [first, second]) {
		if (result.status === "fulfilled") servers.push(result.value);
	}
	for (const result of [first, second, working]) {
		if (result.status === "rejected") throw result.reason;
	}
});

afterAll(async () => {
	await Promise.all(servers.map((server) => server.stop()));
	await worker?.[Symbol.asyncDispose]();
	await drop?.();
});

describe("live updates across server instances", () => {
	it("delivers a change made on one instance to a stream open on another", async () => {
		const [streaming, changing] = servers as [
			ProductionServer,
			ProductionServer,
		];
		const reader = await integrationSignIn(streaming.url, "user");
		const writer = await integrationSignIn(changing.url, "user");
		const created = await fetch(new URL("/api/v1/foos", changing.url).href, {
			body: JSON.stringify({ name: "Watched" }),
			headers: {
				authorization: writer.authorization,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(created.status).toBe(201);
		const { id } = (await created.json()) as { id: string };

		const abort = new AbortController();
		try {
			const res = await fetch(new URL(`/live/foo/${id}`, streaming.url).href, {
				headers: { accept: "text/event-stream", cookie: reader.cookie },
				signal: abort.signal,
			});
			expect(res.status).toBe(200);
			expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
			const sse = liveTestSseRead({ response: res });
			// Subscribed on Redis: anything sent from now on reaches this stream.
			await sse.until("event: ready");

			const renamed = await fetch(
				new URL(`/api/v1/foos/${id}`, changing.url).href,
				{
					body: JSON.stringify({ name: "Watched and renamed" }),
					headers: {
						authorization: writer.authorization,
						"content-type": "application/merge-patch+json",
					},
					method: "PATCH",
				},
			);
			expect(renamed.status).toBe(200);

			// The event arrives while the stream stays open: @preventLeaks' response scan
			// flushes each event rather than holding the body until it ends.
			expect(await sse.until("foo.updated")).toContain(
				`{"id":"${id}","type":"foo.updated"}`,
			);
			await sse.cancel();
		} finally {
			abort.abort();
		}
	});
});
