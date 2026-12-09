import type { Analytics, AnalyticsEvent } from "@n8io/baseline-analytics";
import { describe, expect, it } from "vitest";
import { analyticsBrowserStart } from "./analytics-browser-start.ts";

const config = { actorId: "a1", settings: { clientId: "c1" } };

const fakeCreate = () => {
	const tracked: AnalyticsEvent[] = [];
	let closed = 0;
	const analytics: Analytics = {
		close: async () => {
			closed += 1;
		},
		track: (event) => {
			tracked.push(event);
		},
		[Symbol.asyncDispose]: async () => undefined,
	};
	return {
		closed: () => closed,
		create: async () => analytics,
		tracked,
	};
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("analyticsBrowserStart", () => {
	it("tracks the page opening for the Actor", async () => {
		const fake = fakeCreate();
		analyticsBrowserStart({
			config,
			create: fake.create,
			target: new EventTarget(),
		});
		await flush();
		expect(fake.tracked).toEqual([{ actorId: "a1", name: "app.opened" }]);
	});

	it("opens the client with the settings, not the Actor", async () => {
		const seen: unknown[] = [];
		analyticsBrowserStart({
			config,
			create: async (options) => {
				seen.push(options);
				return null;
			},
			target: new EventTarget(),
		});
		await flush();
		expect(seen).toEqual([{ settings: { clientId: "c1" } }]);
	});

	it("tracks nothing when there is no client to open", async () => {
		const target = new EventTarget();
		const stop = analyticsBrowserStart({
			config,
			create: async () => null,
			target,
		});
		target.dispatchEvent(new Event("pagehide"));
		await flush();
		expect(stop).not.toThrow();
	});

	it("closes the client when the page hides", async () => {
		const fake = fakeCreate();
		const target = new EventTarget();
		analyticsBrowserStart({ config, create: fake.create, target });
		target.dispatchEvent(new Event("pagehide"));
		await flush();
		expect(fake.closed()).toBe(1);
	});

	it("closes the client and stops listening when stopped", async () => {
		const fake = fakeCreate();
		const target = new EventTarget();
		const stop = analyticsBrowserStart({
			config,
			create: fake.create,
			target,
		});
		stop();
		target.dispatchEvent(new Event("pagehide"));
		await flush();
		expect(fake.closed()).toBe(1);
	});

	it("sends nothing and does not throw when the client cannot be made", async () => {
		const target = new EventTarget();
		const stop = analyticsBrowserStart({
			config,
			create: async () => {
				throw new TypeError("bad apiUrl");
			},
			target,
		});
		target.dispatchEvent(new Event("pagehide"));
		await flush();
		expect(stop).not.toThrow();
	});
});
