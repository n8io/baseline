import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsLoggerDefault as logger } from "./analytics-logger-default.ts";
import { analyticsOpenpanelCreate } from "./analytics-openpanel.ts";

const fetchOriginal = globalThis.fetch;

// Stands in for OpenPanel: each request stays open until the test answers it.
const requestsCatch = () => {
	const requests: {
		url: URL;
		init: RequestInit;
		answer: (response: Response | Error) => void;
	}[] = [];
	globalThis.fetch = (url, init) =>
		new Promise<Response>((resolve, reject) => {
			requests.push({
				answer: (response) =>
					response instanceof Error ? reject(response) : resolve(response),
				init: init ?? {},
				url: new URL(url instanceof Request ? url.url : url),
			});
		});
	return requests;
};
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const ok = () => new Response("{}");

afterEach(() => {
	globalThis.fetch = fetchOriginal;
});

describe("analyticsOpenpanelCreate", () => {
	it("posts one track request per event to OpenPanel cloud", async () => {
		const requests = requestsCatch();
		const analytics = analyticsOpenpanelCreate({
			clientId: "id",
			clientSecret: "secret",
		});

		analytics.track({
			actorId: "user-1",
			name: "foo.created",
			properties: { fooId: "foo_1" },
		});
		analytics.track({ actorId: "user-2", name: "foo.deleted" });

		expect(requests.map((r) => r.url.href)).toEqual([
			"https://api.openpanel.dev/track",
			"https://api.openpanel.dev/track",
		]);
		expect(requests[0]?.init.method).toBe("POST");
		expect(JSON.parse(String(requests[0]?.init.body))).toEqual({
			payload: {
				name: "foo.created",
				profileId: "user-1",
				properties: { fooId: "foo_1" },
			},
			type: "track",
		});
		expect(JSON.parse(String(requests[1]?.init.body))).toEqual({
			payload: { name: "foo.deleted", profileId: "user-2" },
			type: "track",
		});
		expect(requests[0]?.init.signal).toBeInstanceOf(AbortSignal);
		for (const r of requests) r.answer(ok());
		await analytics.close();
	});

	it("leaves properties out when they are null", async () => {
		const requests = requestsCatch();
		const analytics = analyticsOpenpanelCreate({ clientId: "id" });

		analytics.track({ actorId: "u", name: "e", properties: null });

		expect(String(requests[0]?.init.body)).toBe(
			'{"payload":{"name":"e","profileId":"u"},"type":"track"}',
		);
		requests[0]?.answer(ok());
		await analytics.close();
	});

	it("sends the client secret in server mode, with no keepalive and no x-client-ip", async () => {
		const requests = requestsCatch();
		const analytics = analyticsOpenpanelCreate({
			clientId: "id",
			clientSecret: "secret",
		});

		analytics.track({ actorId: "u", name: "e" });

		expect(requests[0]?.init.headers).toEqual({
			"content-type": "application/json",
			"openpanel-client-id": "id",
			"openpanel-client-secret": "secret",
		});
		expect(requests[0]?.init.keepalive).toBe(false);
		requests[0]?.answer(ok());
		await analytics.close();
	});

	it.each([
		["left out", { clientId: "id" }],
		["null", { clientId: "id", clientSecret: null }],
	])(
		"sends only the client ID, with keepalive, when clientSecret is %s",
		async (_, options) => {
			const requests = requestsCatch();
			const analytics = analyticsOpenpanelCreate(options);

			analytics.track({ actorId: "u", name: "e" });

			expect(requests[0]?.init.headers).toEqual({
				"content-type": "application/json",
				"openpanel-client-id": "id",
			});
			expect(requests[0]?.init.keepalive).toBe(true);
			requests[0]?.answer(ok());
			await analytics.close();
		},
	);

	it.each([
		[{ apiUrl: "https://analytics.example.com/api" }],
		[{ apiUrl: "https://analytics.example.com/api/" }],
	])("posts to vendor.apiUrl %j", async (vendor) => {
		const requests = requestsCatch();
		const analytics = analyticsOpenpanelCreate({ clientId: "id", vendor });

		analytics.track({ actorId: "u", name: "e" });

		expect(requests.map((r) => r.url.href)).toEqual([
			"https://analytics.example.com/api/track",
		]);
		requests[0]?.answer(ok());
		await analytics.close();
	});

	it.each([[null], [{ apiUrl: null }]])(
		"takes %j as the cloud default",
		async (vendor) => {
			const requests = requestsCatch();
			const analytics = analyticsOpenpanelCreate({ clientId: "id", vendor });

			analytics.track({ actorId: "u", name: "e" });

			expect(requests[0]?.url.href).toBe("https://api.openpanel.dev/track");
			requests[0]?.answer(ok());
			await analytics.close();
		},
	);

	it("refuses a vendor.apiUrl that is not a plain https URL", () => {
		expect(() =>
			analyticsOpenpanelCreate({
				clientId: "id",
				vendor: { apiUrl: "http://analytics.example.com/api" },
			}),
		).toThrow(/^analyticsOpenpanelCreate: vendor\.apiUrl must be an https URL/);
	});

	it("refuses a vendor key other than apiUrl, since it would do nothing", () => {
		const create = () =>
			analyticsOpenpanelCreate({
				clientId: "id",
				vendor: { host: "x" } as never,
			});

		expect(create).toThrow(TypeError);
		expect(create).toThrow(
			"analyticsOpenpanelCreate: vendor.host is not allowed: only apiUrl reaches OpenPanel",
		);
	});

	it("refuses an empty clientId or clientSecret", () => {
		expect(() => analyticsOpenpanelCreate({ clientId: "" })).toThrow(
			"analyticsOpenpanelCreate: clientId must not be empty",
		);
		expect(() =>
			analyticsOpenpanelCreate({ clientId: "id", clientSecret: "" }),
		).toThrow(
			"analyticsOpenpanelCreate: clientSecret must not be empty: leave it out for browser mode",
		);
	});

	it("returns before the send ends, and close waits for it", async () => {
		const requests = requestsCatch();
		const analytics = analyticsOpenpanelCreate({ clientId: "id" });
		analytics.track({ actorId: "u", name: "e" });
		let closed = false;

		const closing = analytics.close().then(() => {
			closed = true;
		});
		await tick();
		expect(closed).toBe(false);

		requests[0]?.answer(ok());
		await closing;
		expect(closed).toBe(true);
	});

	it("await using waits for the send in flight when its block ends", async () => {
		const requests = requestsCatch();
		let closed = false;

		const block = (async () => {
			await using analytics = analyticsOpenpanelCreate({ clientId: "id" });
			analytics.track({ actorId: "u", name: "e" });
		})().then(() => {
			closed = true;
		});
		await tick();
		expect(closed).toBe(false);

		requests[0]?.answer(ok());
		await block;
		expect(closed).toBe(true);
	});

	it("keeps at most 4 requests open, and close waits for the ones still waiting", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = analyticsOpenpanelCreate({ clientId: "id" });
		for (let i = 0; i < 10; i += 1) {
			analytics.track({ actorId: "u", name: `e${i}` });
		}
		expect(requests).toHaveLength(4);

		const closing = analytics.close();
		while (requests.length < 10) {
			for (const r of requests) r.answer(ok());
			await tick();
		}
		for (const r of requests) r.answer(ok());
		await closing;

		expect(requests).toHaveLength(10);
		expect(warn.calls).toEqual([]);
	});

	it.each([
		["a failed request", new Error("connect ECONNREFUSED")],
		["an error status", new Response("{}", { status: 401 })],
	])("logs and drops the event on %s", async (_, answer) => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = analyticsOpenpanelCreate({ clientId: "id" });

		analytics.track({ actorId: "u", name: "e" });
		requests[0]?.answer(answer);
		await analytics.close();

		expect(warn.calls).toEqual([
			[{ dropped: 1, err: expect.any(Error) }, "Dropped analytics events"],
		]);
	});

	it("carries the status of an error answer in the warning", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = analyticsOpenpanelCreate({ clientId: "id" });

		analytics.track({ actorId: "u", name: "e" });
		requests[0]?.answer(new Response("{}", { status: 401 }));
		await analytics.close();

		expect(warn.calls[0]?.[0]).toMatchObject({
			err: expect.objectContaining({ message: "OpenPanel answered 401" }),
		});
	});

	it.each([
		["a body", ok()],
		["no body", new Response(null, { status: 204 })],
	])("logs nothing when OpenPanel answers ok with %s", async (_, answer) => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = analyticsOpenpanelCreate({ clientId: "id" });

		analytics.track({ actorId: "u", name: "e" });
		requests[0]?.answer(answer);
		await analytics.close();

		expect(warn.calls).toEqual([]);
	});

	it("skips sends while OpenPanel keeps failing, without a request", async () => {
		const requests = requestsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const analytics = analyticsOpenpanelCreate({ clientId: "id" });

		for (let i = 0; i < 5; i += 1) {
			analytics.track({ actorId: "u", name: "e" });
			requests[i]?.answer(new Response("{}", { status: 500 }));
			await analytics.close();
		}
		analytics.track({ actorId: "u", name: "e" });
		await analytics.close();

		expect(requests).toHaveLength(5);
		expect(warn.calls.length).toBeGreaterThan(0);
	});
});
