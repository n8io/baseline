import { getEventListeners } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { type LiveHub, liveHubMemoryCreate } from "./index.ts";
import { liveHubCreate, liveHubStreams } from "./live-hub.ts";
import { liveLoggerDefault } from "./live-logger-default.ts";
import {
	liveStreamBuild,
	liveStreamCreate,
	liveStreamHeartbeatMs,
	liveStreamMaxMs,
	liveStreamOwnerMax,
	liveStreamRetryMs,
} from "./live-stream.ts";
import { liveTestAppCreate } from "./live-test-app.ts";
import { liveTestSseRead } from "./live-test-sse.ts";

const open = async (
	app: ReturnType<typeof liveTestAppCreate>,
	path = "/live/foo/foo_1",
) => {
	const response = await app.request(path);
	const sse = liveTestSseRead({ response });
	await sse.until("event: ready");
	return { response, sse };
};

// As many streams as one owner may hold open, all for user-1.
const ownerStreamsOpen = (app: ReturnType<typeof liveTestAppCreate>) =>
	Promise.all(
		Array.from({ length: liveStreamOwnerMax }, () =>
			open(app, "/live/foo/foo_1?owner=user-1"),
		),
	);

// A stream on `liveHub` whose subscribe has not finished: `listening` settles it, `sse` is the open response.
const subscribePendingOpen = async (liveHub: LiveHub) => {
	const listening = Promise.withResolvers<() => void>();
	liveHubStreams(liveHub, "liveStreamCreate").listen = () => listening.promise;
	const sse = liveTestSseRead({
		response: await liveTestAppCreate(liveHub).request("/live/foo/foo_1"),
	});
	return { listening, sse };
};

// A stream on `liveHub` that its request can abort, read up to its ready event.
const abortableOpen = async (liveHub: LiveHub) => {
	const request = new AbortController();
	const sse = liveTestSseRead({
		response: liveStreamCreate({
			channel: "foo",
			expiresAt: Number.POSITIVE_INFINITY,
			id: "foo_1",
			liveHub,
			signal: request.signal,
		}),
	});
	await sse.until("event: ready");
	return { request, sse };
};

// How many tracked streams have ended: wraps `streams.track` to count each untrack.
const untrackedCount = (streams: ReturnType<typeof liveHubStreams>) => {
	const track = streams.track;
	const counter = { count: 0 };
	streams.track = (end) => {
		const untrack = track(end);
		return () => {
			counter.count += 1;
			untrack();
		};
	};
	return counter;
};

describe("liveStreamCreate", () => {
	it("answers an SSE response that sends ready once subscribed", async () => {
		await using liveHub = liveHubMemoryCreate();
		const { response, sse } = await open(liveTestAppCreate(liveHub));

		expect(response.headers.get("Content-Type")).toBe("text/event-stream");
		expect(response.headers.get("Cache-Control")).toBe(
			"no-cache, no-transform",
		);
		expect(await sse.until("\n\n")).toMatch(
			/^retry: \d+\n\nid: 1\nevent: ready\ndata: \n\n$/,
		);
	});

	it("answered through a Hono context, it keeps the headers middleware set", async () => {
		await using liveHub = liveHubMemoryCreate();
		const app = new Hono()
			.use(async (c, next) => {
				c.header("X-Request-Id", "req_1");
				await next();
			})
			.route("/", liveTestAppCreate(liveHub));
		const { response } = await open(app);

		expect(response.headers.get("X-Request-Id")).toBe("req_1");
		expect(response.headers.get("Content-Type")).toBe("text/event-stream");
	});

	it("answers the headers a proxy needs to stream it", async () => {
		await using liveHub = liveHubMemoryCreate();
		const { response } = await open(liveTestAppCreate(liveHub));

		expect(response.headers.get("Cache-Control")).toBe(
			"no-cache, no-transform",
		);
		expect(response.headers.get("X-Accel-Buffering")).toBe("no");
	});

	it("opens with a retry hint and gives every event a rising id", async () => {
		await using liveHub = liveHubMemoryCreate();
		const { sse } = await open(
			liveTestAppCreate(liveHub, { timing: { retryMs: () => 3000 } }),
		);
		await liveHub.send("foo", { id: "foo_1", type: "foo.updated" });
		await liveHub.send("foo", { id: "foo_1", type: "foo.updated" });

		const text = await sse.until("id: 3\n");

		expect(text).toMatch(/^retry: 3000\n\nid: 1\nevent: ready\ndata: \n\n/);
		expect(text).toContain(
			'id: 2\ndata: {"id":"foo_1","type":"foo.updated"}\n\n',
		);
		expect(text).toContain(
			'id: 3\ndata: {"id":"foo_1","type":"foo.updated"}\n\n',
		);
	});

	it("continues the ids after the Last-Event-ID of a reconnect", async () => {
		await using liveHub = liveHubMemoryCreate();
		const app = liveTestAppCreate(liveHub);
		const response = await app.request("/live/foo/foo_1", {
			headers: { "Last-Event-ID": "41" },
		});
		const sse = liveTestSseRead({ response });

		expect(await sse.until("event: ready")).toContain("id: 42\nevent: ready");
		await sse.cancel();
	});

	it.each([
		"abc",
		String(Number.MAX_SAFE_INTEGER),
		String(Number.MAX_SAFE_INTEGER + 1),
	])("starts over on a Last-Event-ID of %s", async (lastEventId) => {
		await using liveHub = liveHubMemoryCreate();
		const app = liveTestAppCreate(liveHub);
		const response = await app.request("/live/foo/foo_1", {
			headers: { "Last-Event-ID": lastEventId },
		});
		const sse = liveTestSseRead({ response });

		expect(await sse.until("event: ready")).toContain("id: 1\nevent: ready");
		await sse.cancel();
	});

	it("sends a comment every 20 s", () => {
		expect(liveStreamHeartbeatMs).toBe(20_000);
	});

	it("sends a comment on each heartbeat", async () => {
		await using liveHub = liveHubMemoryCreate();
		const app = liveTestAppCreate(liveHub, { timing: { heartbeatMs: 20 } });
		const { sse } = await open(app);

		expect(await sse.until(": heartbeat\n\n")).toMatch(
			/^retry: \d+\n\nid: 1\nevent: ready\ndata: \n\n: heartbeat\n\n/,
		);
	});

	it("stays open for 5 minutes at most", () => {
		expect(liveStreamMaxMs).toBe(5 * 60_000);
	});

	it.each([
		{
			expiresInMs: 60 * 60_000,
			maxMs: 100,
			when: "after its longest life",
		},
		{
			expiresInMs: 100,
			maxMs: liveStreamMaxMs,
			when: "at expiresAt when sooner",
		},
	])("closes $when with a retry", async ({ expiresInMs, maxMs }) => {
		await using liveHub = liveHubMemoryCreate();
		const app = liveTestAppCreate(liveHub, {
			expiresAt: () => Date.now() + expiresInMs,
			timing: { maxMs, retryMs: () => 5000 },
		});
		const { sse } = await open(app);
		let ended = false;
		const end = sse.end().then((text) => {
			ended = true;
			return text;
		});

		expect(ended).toBe(false);

		expect((await end).endsWith("retry: 5000\n\n")).toBe(true);
	});

	it("allows 5 open streams for one owner", () => {
		expect(liveStreamOwnerMax).toBe(5);
	});

	it("answers 429 RateLimited past the owner's cap, and counts only that owner", async () => {
		await using liveHub = liveHubMemoryCreate();
		const app = liveTestAppCreate(liveHub, { ownerFromQuery: true });
		const streams = await ownerStreamsOpen(app);

		const refused = await app.request("/live/foo/foo_1?owner=user-1");
		const other = await open(app, "/live/foo/foo_1?owner=user-2");

		expect({
			body: await refused.json(),
			retryAfter: refused.headers.get("Retry-After"),
			status: refused.status,
			type: refused.headers.get("Content-Type"),
		}).toEqual({
			body: {
				code: "RateLimited",
				status: 429,
				title: "Too Many Requests",
				type: "urn:baseline:problem:rate-limited",
			},
			retryAfter: "5",
			status: 429,
			type: "application/problem+json",
		});
		expect(other.response.status).toBe(200);
		await Promise.all([...streams, other].map(({ sse }) => sse.cancel()));
	});

	it("frees a slot when one of the owner's streams closes", async () => {
		await using liveHub = liveHubMemoryCreate();
		const app = liveTestAppCreate(liveHub, { ownerFromQuery: true });
		const streams = await ownerStreamsOpen(app);
		await streams[0]?.sse.cancel();

		await expect
			.poll(
				async () => (await app.request("/live/foo/foo_1?owner=user-1")).status,
			)
			.toBe(200);
		await Promise.all(streams.map(({ sse }) => sse.cancel()));
	});

	it("picks the retry between 1000 and 5000 ms", () => {
		expect(
			[0, 0.5, 0.999_999].map((random) => liveStreamRetryMs(() => random)),
		).toEqual([1000, 3000, 5000]);
	});

	it("await using closes the hub when its block ends", async () => {
		let closed: LiveHub;
		{
			await using liveHub = liveHubMemoryCreate();
			closed = liveHub;
		}

		const response = await liveTestAppCreate(closed).request("/live/foo/foo_1");

		expect(await liveTestSseRead({ response }).end()).toMatch(
			/^retry: \d+\n\n$/,
		);
	});

	it("a client that goes away stops listening and no longer holds close()", async () => {
		const liveHub = liveHubMemoryCreate();
		const streams = liveHubStreams(liveHub, "liveStreamCreate");
		const listen = streams.listen;
		let unlistened = 0;
		streams.listen = async (...args) => {
			const unlisten = await listen(...args);
			return () => {
				unlistened += 1;
				unlisten();
			};
		};
		const { sse } = await open(liveTestAppCreate(liveHub));

		await sse.cancel();

		await expect.poll(() => unlistened).toBe(1);
		await expect(liveHub.close()).resolves.toBeUndefined();
	});

	it("an aborted request ends the stream and no longer holds close()", async () => {
		const liveHub = liveHubMemoryCreate();
		const { request, sse } = await abortableOpen(liveHub);

		request.abort();

		expect(await sse.end()).toMatch(
			/^retry: \d+\n\nid: 1\nevent: ready\ndata: \n\n$/,
		);
		await expect(liveHub.close()).resolves.toBeUndefined();
	});

	it("a request aborted before the stream starts never subscribes", async () => {
		await using liveHub = liveHubMemoryCreate();
		const streams = liveHubStreams(liveHub, "liveStreamCreate");
		const listen = streams.listen;
		let listens = 0;
		streams.listen = (...args) => {
			listens += 1;
			return listen(...args);
		};
		const sse = liveTestSseRead({
			response: liveStreamCreate({
				channel: "foo",
				expiresAt: Number.POSITIVE_INFINITY,
				id: "foo_1",
				liveHub,
				signal: AbortSignal.abort(),
			}),
		});

		expect(await sse.end()).toBe("");
		expect(listens).toBe(0);
	});

	it("drops a page that stops reading once 64 KiB wait for it", async () => {
		await using liveHub = liveHubMemoryCreate();
		const sse = liveTestSseRead({
			response: liveStreamCreate({
				channel: "foo",
				expiresAt: Number.POSITIVE_INFINITY,
				id: "foo_1",
				liveHub,
			}),
		});
		await sse.until("event: ready");

		for (let sent = 0; sent < 2000; sent += 1) {
			await liveHub.send("foo", { id: "foo_1", type: "foo.updated" });
		}

		expect(await sse.end()).toMatch(/retry: \d+\n\n$/);
	});

	it("close() does not wait on a subscribe that never finishes", async () => {
		const liveHub = liveHubMemoryCreate();
		let lates = 0;
		const late = () => {
			lates += 1;
		};
		const { listening, sse } = await subscribePendingOpen(liveHub);

		await liveHub.close();
		expect(await sse.end()).toMatch(/^retry: \d+\n\nretry: \d+\n\n$/);

		listening.resolve(late);
		await expect.poll(() => lates).toBe(1);
	});

	it("logs a late subscribe that fails after close() gave up on it", async () => {
		using warn = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "warn",
		});
		const liveHub = liveHubMemoryCreate();
		const { listening, sse } = await subscribePendingOpen(liveHub);

		await liveHub.close();
		await sse.end();
		listening.reject(new Error("late subscribe failed"));

		await expect
			.poll(() => warn.calls)
			.toEqual([
				[
					{ err: new Error("late subscribe failed") },
					"Live stream late subscribe failed; the stream is already closed and ignores it",
				],
			]);
	});

	it("holds no slot for a stream without an owner", async () => {
		await using liveHub = liveHubMemoryCreate();
		const app = liveTestAppCreate(liveHub);
		const streams = await Promise.all(
			Array.from({ length: liveStreamOwnerMax + 1 }, () => open(app)),
		);
		const direct = await Promise.all(
			Array.from({ length: liveStreamOwnerMax + 1 }, () =>
				abortableOpen(liveHub),
			),
		);

		expect(streams.map(({ response }) => response.status)).toEqual(
			streams.map(() => 200),
		);
		expect(direct).toHaveLength(liveStreamOwnerMax + 1);
		await Promise.all([...streams, ...direct].map(({ sse }) => sse.cancel()));
	});

	it("refuses an expiresAt that is not a number", async () => {
		await using liveHub = liveHubMemoryCreate();
		const call = (expiresAt: unknown) => () =>
			Reflect.apply(liveStreamCreate, undefined, [
				{ channel: "foo", expiresAt, id: "foo_1", liveHub },
			]);

		expect(call(Number.NaN)).toThrow(TypeError);
		expect(call(Number.NaN)).toThrow(
			"liveStreamCreate: expiresAt must be a number",
		);
		expect(call("soon")).toThrow(
			"liveStreamCreate: expiresAt must be a number",
		);
	});

	it("refuses a hub it did not make", () => {
		expect(() =>
			liveStreamCreate({
				channel: "foo",
				expiresAt: Number.POSITIVE_INFINITY,
				id: "foo_1",
				liveHub: {
					close: async () => {},
					[Symbol.asyncDispose]: async () => {},
					send: async () => {},
				},
			}),
		).toThrow(
			"liveStreamCreate: liveHub must come from liveHubRedisCreate or liveHubMemoryCreate",
		);
	});

	const timersOpen = (): number =>
		process.getActiveResourcesInfo().filter((name) => name === "Timeout")
			.length;

	it("logs a subscribe that failed, and ends with a retry", async () => {
		using error = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "error",
		});
		const liveHub = liveHubMemoryCreate();
		liveHubStreams(liveHub, "liveStreamCreate").listen = async () => {
			throw new Error("subscribe failed");
		};
		const sse = liveTestSseRead({
			response: await liveTestAppCreate(liveHub).request("/live/foo/foo_1"),
		});

		expect(await sse.end()).toMatch(/^retry: \d+\n\nretry: \d+\n\n$/);
		expect(error.calls).toEqual([
			[
				{ err: new Error("subscribe failed") },
				"Live stream failed to subscribe; its client gets no updates",
			],
		]);
		await liveHub.close();
	});

	it("logs failed subscribes once per 30 s, with how many went unlogged", async () => {
		using error = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "error",
		});
		const clock = { at: 0 };
		await using liveHub = liveHubCreate(
			{
				close: async () => {},
				publish: async () => {},
				subscribe: async () => {
					throw new Error("subscribe failed");
				},
			},
			{ now: () => clock.at },
		);
		const app = liveTestAppCreate(liveHub);
		const fail = async () => {
			const sse = liveTestSseRead({
				response: await app.request("/live/foo/foo_1"),
			});
			await sse.end();
		};

		for (let i = 0; i < 3; i += 1) await fail();
		expect(error.calls).toHaveLength(1);

		clock.at = 30_000;
		await fail();

		expect(error.calls).toHaveLength(2);
		expect(error.calls[1]?.[0]).toEqual({
			err: new Error("subscribe failed"),
			unlogged: 2,
		});
	});

	it("leaves no timer, abort listener or tracked end behind once it ends", async () => {
		let lost = (): void => {};
		const liveHub = liveHubCreate({
			close: async () => {},
			publish: async () => {},
			resyncListen: (resync) => {
				lost = resync;
			},
			subscribe: async () => {},
		});
		const streams = liveHubStreams(liveHub, "liveStreamCreate");
		const untracked = untrackedCount(streams);
		const baseline = timersOpen();
		const { request, sse } = await abortableOpen(liveHub);
		// A resync pending, a heartbeat running and the lifetime ticking: three timers.
		lost();
		expect(timersOpen()).toBe(baseline + 3);
		expect(getEventListeners(request.signal, "abort")).toHaveLength(1);

		request.abort();
		// Taken off at the abort itself, not only once the stream has wound down.
		expect(getEventListeners(request.signal, "abort")).toHaveLength(0);
		await sse.end();

		expect(timersOpen()).toBe(baseline);
		expect(untracked.count).toBe(1);
		await liveHub.close();
	});

	it("takes the abort listener off when the stream ends on its own", async () => {
		const liveHub = liveHubMemoryCreate();
		const { request, sse } = await abortableOpen(liveHub);

		await liveHub.close();
		await sse.end();

		expect(getEventListeners(request.signal, "abort")).toHaveLength(0);
	});

	// The stream opens with `retry: 1000\n\n` (13 bytes) and `id: 1\nevent: ready\ndata: \n\n` (28 bytes),
	// then each update is `id: N\ndata: {json}\n\n`; all ASCII, so bytes equal characters.
	it.each([
		{ dropped: false, queued: 64 * 1024 - 1 },
		{ dropped: true, queued: 64 * 1024 },
	])(
		"holds exactly 64 KiB unread: $queued bytes queued drops $dropped",
		async ({ dropped, queued }) => {
			await using liveHub = liveHubMemoryCreate();
			const streams = liveHubStreams(liveHub, "liveStreamCreate");
			const untracked = untrackedCount(streams);
			const response = liveStreamBuild(
				{
					channel: "foo",
					expiresAt: Number.POSITIVE_INFINITY,
					id: "foo_1",
					liveHub,
				},
				{ retryMs: () => 1000 },
			);
			if (!response.body) throw new Error("expected a streaming body");
			const reader = response.body.getReader();
			const opening = "retry: 1000\n\nid: 1\nevent: ready\ndata: \n\n";
			const update = (type: string) => ({ id: "foo_1", type });
			const eventText = (n: number, type: string) =>
				`id: ${n}\ndata: ${JSON.stringify(update(type))}\n\n`;
			const padding = queued - opening.length - eventText(2, "").length;
			const type = "t".repeat(padding);
			await sleep(20);

			await liveHub.send("foo", update(type));
			await sleep(20);

			expect(untracked.count).toBe(dropped ? 1 : 0);
			let expected = opening + eventText(2, type);
			if (!dropped) {
				// One byte below the line: the next update crosses it.
				await liveHub.send("foo", update("t"));
				expected += eventText(3, "t");
			}
			await expect.poll(() => untracked.count).toBe(1);
			let text = "";
			for (;;) {
				const next = await reader.read();
				if (next.done) break;
				text += new TextDecoder().decode(next.value);
			}
			if (dropped) expect(expected.length).toBe(64 * 1024);
			expect(text).toBe(`${expected}retry: 1000\n\n`);
		},
	);
});
