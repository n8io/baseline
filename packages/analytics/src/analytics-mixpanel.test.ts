import { setTimeout } from "node:timers/promises";
import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsLoggerDefault as logger } from "./analytics-logger-default.ts";
import { analyticsMixpanelCreate } from "./analytics-mixpanel.ts";

const fetchOriginal = globalThis.fetch;

// Stands in for Mixpanel: each request stays open until the test answers it.
const requestsCatch = () => {
	const requests: {
		url: string;
		init: RequestInit;
		answer: (response: Response | Error) => void;
	}[] = [];
	globalThis.fetch = ((url: string, init: RequestInit) =>
		new Promise<Response>((resolve, reject) => {
			requests.push({
				answer: (response) =>
					response instanceof Error ? reject(response) : resolve(response),
				init,
				url,
			});
		})) as typeof fetch;
	return requests;
};

// Short enough that a test waits it out; the default is 1 s.
const flushIntervalMs = 5;
const create = (options: { now?: () => number } = {}) =>
	analyticsMixpanelCreate({ flushIntervalMs, token: "token", ...options });
const flushWait = () => setTimeout(flushIntervalMs * 4);

afterEach(() => {
	globalThis.fetch = fetchOriginal;
});

describe("analyticsMixpanelCreate", () => {
	it("posts the event to /track with the token and the Actor's id as distinct_id", async () => {
		const requests = requestsCatch();
		await using analytics = create();

		analytics.track({
			actorId: "user-1",
			name: "foo.created",
			properties: { fooId: "foo_1" },
		});
		await flushWait();

		expect(requests.map((r) => r.url)).toEqual([
			"https://api.mixpanel.com/track?ip=0&strict=1",
		]);
		expect(requests[0]?.init.method).toBe("POST");
		expect(JSON.parse(String(requests[0]?.init.body))).toEqual([
			{
				event: "foo.created",
				properties: { distinct_id: "user-1", fooId: "foo_1", token: "token" },
			},
		]);
		expect(requests[0]?.init.signal).toBeInstanceOf(AbortSignal);
		expect(requests[0]?.init.headers).toEqual({
			"content-type": "application/json",
		});
		requests[0]?.answer(new Response("{}"));
	});

	it("posts to vendor.host when one is given", async () => {
		const requests = requestsCatch();
		await using analytics = analyticsMixpanelCreate({
			flushIntervalMs,
			token: "token",
			vendor: { host: "api-eu.mixpanel.com" },
		});

		analytics.track({ actorId: "user-1", name: "foo.created" });
		await flushWait();

		expect(requests.map((r) => r.url)).toEqual([
			"https://api-eu.mixpanel.com/track?ip=0&strict=1",
		]);
		requests[0]?.answer(new Response("{}"));
	});

	it.each([
		"",
		"https://api-eu.mixpanel.com",
		"api-eu.mixpanel.com/",
		"evil.example/x?",
	])("refuses vendor.host %j, which is not a bare host name", (host) => {
		expect(() =>
			analyticsMixpanelCreate({ token: "token", vendor: { host } }),
		).toThrow(
			/^analyticsMixpanelCreate: vendor\.host must be a bare host name/,
		);
	});

	it("takes a null vendor or vendor.host as left out", async () => {
		const requests = requestsCatch();

		analyticsMixpanelCreate({
			flushIntervalMs,
			token: "token",
			vendor: null,
		}).track({
			actorId: "user-1",
			name: "foo.created",
		});
		analyticsMixpanelCreate({
			flushIntervalMs,
			token: "token",
			vendor: { host: null },
		}).track({
			actorId: "user-1",
			name: "foo.created",
		});
		await flushWait();

		expect(requests.map((r) => r.url)).toEqual([
			"https://api.mixpanel.com/track?ip=0&strict=1",
			"https://api.mixpanel.com/track?ip=0&strict=1",
		]);
	});

	it("refuses an empty token", () => {
		const create = () => analyticsMixpanelCreate({ token: "" });

		expect(create).toThrow(TypeError);
		expect(create).toThrow("analyticsMixpanelCreate: token must not be empty");
	});

	it("sends an event whose properties are null like one without", async () => {
		const requests = requestsCatch();
		await using analytics = create();

		analytics.track({
			actorId: "user-1",
			name: "foo.created",
			properties: null,
		});
		await flushWait();

		expect(JSON.parse(String(requests[0]?.init.body))).toEqual([
			{
				event: "foo.created",
				properties: { distinct_id: "user-1", token: "token" },
			},
		]);
		requests[0]?.answer(new Response("{}"));
	});

	it("refuses a vendor key other than host, since it would do nothing", () => {
		const create = () =>
			analyticsMixpanelCreate({
				token: "token",
				vendor: { geolocate: true } as never,
			});

		expect(create).toThrow(TypeError);
		expect(create).toThrow(
			"analyticsMixpanelCreate: vendor.geolocate is not allowed: only host reaches Mixpanel",
		);
	});

	it("returns before the send ends, and close waits for it", async () => {
		const requests = requestsCatch();
		const analytics = create();
		analytics.track({ actorId: "user-1", name: "foo.created" });
		let closed = false;

		const closing = analytics.close().then(() => {
			closed = true;
		});
		await Promise.resolve();
		expect(closed).toBe(false);

		requests[0]?.answer(new Response("{}"));
		await closing;
		expect(closed).toBe(true);
	});

	it("await using waits for the send in flight when its block ends", async () => {
		const requests = requestsCatch();
		let closed = false;

		const block = (async () => {
			await using analytics = create();
			analytics.track({ actorId: "user-1", name: "foo.created" });
		})().then(() => {
			closed = true;
		});
		await setTimeout(10);
		expect(closed).toBe(false);

		requests[0]?.answer(new Response("{}"));
		await block;
		expect(closed).toBe(true);
	});

	it.each([
		["a failed request", new Error("connect ECONNREFUSED")],
		["an error status", new Response("{}", { status: 400 })],
	])("logs and drops the event on %s", async (_, answer) => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = create();

		analytics.track({ actorId: "user-1", name: "foo.created" });
		await flushWait();
		requests[0]?.answer(answer);
		await analytics.close();

		expect(warn.calls).toEqual([
			[{ dropped: 1, err: expect.any(Error) }, "Dropped analytics events"],
		]);
	});

	it("carries the status of an error answer in the warning", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = create();

		analytics.track({ actorId: "user-1", name: "foo.created" });
		await flushWait();
		requests[0]?.answer(new Response("{}", { status: 400 }));
		await analytics.close();

		expect(((warn.calls[0]?.[0] ?? {}) as { err?: Error }).err?.message).toBe(
			"Mixpanel answered 400",
		);
	});

	it.each([
		["a body", new Response("{}")],
		["no body", new Response(null, { status: 204 })],
	])("logs nothing when Mixpanel answers ok with %s", async (_, answer) => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = create();

		analytics.track({ actorId: "user-1", name: "foo.created" });
		await flushWait();
		requests[0]?.answer(answer);
		await analytics.close();

		expect(warn.calls).toEqual([]);
	});

	it("sends 120 events as 3 requests: two full batches and the rest on the timer", async () => {
		const requests = requestsCatch();
		const analytics = create();

		for (let i = 0; i < 120; i += 1) {
			analytics.track({ actorId: "user-1", name: `e${i}` });
		}
		expect(requests).toHaveLength(2);
		await flushWait();

		expect(requests).toHaveLength(3);
		expect(
			requests.map(
				(r) => (JSON.parse(String(r.init.body)) as unknown[]).length,
			),
		).toEqual([50, 50, 20]);
		for (const r of requests) r.answer(new Response("{}"));
		await analytics.close();
	});

	it("keeps at most 4 requests open against a Mixpanel that never answers, and warns once", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = create();

		for (let i = 0; i < 400; i += 1) {
			analytics.track({ actorId: "user-1", name: `e${i}` });
		}
		await flushWait();

		expect(requests).toHaveLength(4);
		expect(warn.calls).toStrictEqual([
			[{ dropped: 50 }, "Dropped analytics events"],
		]);
		for (const r of requests) r.answer(new Error("unreachable"));
		await analytics.close();
	});

	it("warns again once the throttle window passes, with the count since the last warn", async () => {
		requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		let clock = 0;
		const analytics = create({ now: () => clock });
		const fill = () => {
			for (let i = 0; i < 250; i += 1) {
				analytics.track({ actorId: "user-1", name: `e${i}` });
			}
		};

		fill();
		clock += 5000;
		fill();
		clock += 6000;
		fill();

		expect(warn.calls.map(([fields]) => fields)).toEqual([
			{ dropped: 50 },
			{ dropped: 300 },
		]);
	});

	it("skips sends while the breaker is open, without a request", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = create();

		for (let i = 0; i < 5; i += 1) {
			analytics.track({ actorId: "user-1", name: "e" });
			await flushWait();
			requests[i]?.answer(new Response("{}", { status: 500 }));
			await setTimeout(0);
		}
		analytics.track({ actorId: "user-1", name: "e" });
		await flushWait();

		expect(requests).toHaveLength(5);
		expect(warn.calls).toHaveLength(1);
		await analytics.close();
	});

	it("close sends what is buffered", async () => {
		const requests = requestsCatch();
		const analytics = create();
		analytics.track({ actorId: "user-1", name: "foo.created" });

		const closing = analytics.close();

		expect(requests).toHaveLength(1);
		requests[0]?.answer(new Response("{}"));
		await closing;
	});

	it("close waits for a free request instead of dropping the buffer", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = create();
		for (let i = 0; i < 200; i += 1) {
			analytics.track({ actorId: "user-1", name: `e${i}` });
		}
		analytics.track({ actorId: "user-1", name: "last" });

		const closing = analytics.close();
		requests[0]?.answer(new Response("{}"));
		await setTimeout(0);

		expect(requests).toHaveLength(5);
		for (const r of requests.slice(1)) r.answer(new Response("{}"));
		await closing;
		expect(warn.calls).toEqual([]);
	});

	it("does not open the breaker on an error status that blames the events", async () => {
		const requests = requestsCatch();
		const analytics = create();

		for (let i = 0; i < 6; i += 1) {
			analytics.track({ actorId: "user-1", name: "e" });
			await flushWait();
			requests[i]?.answer(new Response("{}", { status: 400 }));
			await setTimeout(0);
		}

		expect(requests).toHaveLength(6);
		await analytics.close();
	});

	it.each([
		["a network failure", () => new Error("connect ECONNREFUSED")],
		["a 429", () => new Response("{}", { status: 429 })],
		["a 503", () => new Response("{}", { status: 503 })],
	])("opens the breaker after five sends that end in %s", async (_, answer) => {
		const requests = requestsCatch();
		const analytics = create();

		for (let i = 0; i < 6; i += 1) {
			analytics.track({ actorId: "user-1", name: "e" });
			await flushWait();
			requests[i]?.answer(answer());
			await setTimeout(0);
		}

		expect(requests).toHaveLength(5);
		await analytics.close();
	});

	it("close reports the drops its throttle held back", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = create();
		for (let i = 0; i < 400; i += 1) {
			analytics.track({ actorId: "user-1", name: `e${i}` });
		}

		const closing = analytics.close();
		for (const r of requests) r.answer(new Response("{}"));
		await closing;

		expect(warn.calls.map(([fields]) => fields)).toStrictEqual([
			{ dropped: 50 },
			{ dropped: 150 },
		]);
	});

	it("close with nothing buffered does not wait for a free request", async () => {
		const requests = requestsCatch();
		const analytics = create();
		for (let i = 0; i < 200; i += 1) {
			analytics.track({ actorId: "user-1", name: `e${i}` });
		}
		let closed = false;

		const closing = analytics.close().then(() => {
			closed = true;
		});
		await setTimeout(0);

		expect(closed).toBe(false);
		for (const r of requests) r.answer(new Response("{}"));
		await closing;
	});
});
