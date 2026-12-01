import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import { liveHubRedisCreate } from "./index.ts";
import { liveLoggerDefault } from "./live-logger-default.ts";

const update = { id: "foo_1", type: "foo.updated" };

const fakeRedisClientCreate = () => {
	const state = { failing: true, publishes: 0 };
	const client = {
		close: async () => undefined,
		connect: async () => undefined,
		destroy: () => undefined,
		duplicate: () => client,
		on: () => client,
		publish: async () => {
			state.publishes += 1;
			if (state.failing) throw new Error("Redis down");
			return 1;
		},
		subscribe: async () => undefined,
		unsubscribe: async () => undefined,
	};
	return { client, state };
};

describe("liveHubRedisCreate send breaker", () => {
	it("skips Redis after 5 failed sends until the cool-down, then a probe closes it", async () => {
		using warn = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "warn",
		});
		let clock = 0;
		const { client, state } = fakeRedisClientCreate();
		const liveHub = liveHubRedisCreate({
			now: () => clock,
			redisClient: client,
		});

		for (let i = 0; i < 5; i += 1) await liveHub.send("foo", update);
		expect(state.publishes).toBe(5);

		await liveHub.send("foo", update);
		await liveHub.send("foo", update);
		expect(state.publishes).toBe(5);

		clock = 5000;
		state.failing = false;
		await liveHub.send("foo", update);
		expect(state.publishes).toBe(6);

		await liveHub.send("foo", update);
		expect(state.publishes).toBe(7);
		expect(warn.calls.length).toBeGreaterThan(0);
	});

	it("a failed probe skips again for another cool-down", async () => {
		using _warn = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "warn",
		});
		let clock = 0;
		const { client, state } = fakeRedisClientCreate();
		const liveHub = liveHubRedisCreate({
			now: () => clock,
			redisClient: client,
		});
		for (let i = 0; i < 5; i += 1) await liveHub.send("foo", update);

		clock = 5000;
		await liveHub.send("foo", update);
		await liveHub.send("foo", update);

		expect(state.publishes).toBe(6);
	});
});
