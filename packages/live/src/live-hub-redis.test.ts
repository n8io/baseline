import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import { liveHubRedisCreate } from "./index.ts";
import { liveHubStreams } from "./live-hub.ts";
import { liveLoggerDefault } from "./live-logger-default.ts";

const update = { id: "foo_1", type: "foo.updated" };

const fakeRedisClientCreate = () => {
	const signals: AbortSignal[] = [];
	const state = {
		failing: true,
		publishes: 0,
		signals,
	};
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
		withAbortSignal: (signal: AbortSignal) => {
			state.signals.push(signal);
			return client;
		},
	};
	return { client, state };
};

// Runs `body` with every timer firing on the next tick, so a 1 s command timeout passes at once.
const timersHurried = async (body: () => Promise<void>): Promise<void> => {
	const real = globalThis.setTimeout;
	globalThis.setTimeout = Object.assign(
		(run: () => void) => real(run, 0),
		real,
	);
	try {
		await body();
	} finally {
		globalThis.setTimeout = real;
	}
};

// A hub over a Redis that is down, and the clock it reads, which the test moves by hand.
const breakerHubCreate = () => {
	const clock = { at: 0 };
	const { client, state } = fakeRedisClientCreate();
	const liveHub = liveHubRedisCreate({
		now: () => clock.at,
		redisClient: client,
	});
	return { clock, liveHub, state };
};

// Sends the update `times` times in a row, each after the last has settled.
const sendTimes = async (
	liveHub: ReturnType<typeof breakerHubCreate>["liveHub"],
	times: number,
): Promise<void> => {
	for (let i = 0; i < times; i += 1) await liveHub.send("foo", update);
};

describe("liveHubRedisCreate send breaker", () => {
	it("skips Redis after 5 failed sends until the cool-down, then a probe closes it", async () => {
		using warn = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "warn",
		});
		const { clock, liveHub, state } = breakerHubCreate();

		await sendTimes(liveHub, 5);
		expect(state.publishes).toBe(5);

		await sendTimes(liveHub, 2);
		expect(state.publishes).toBe(5);

		clock.at = 5000;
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
		const { clock, liveHub, state } = breakerHubCreate();
		await sendTimes(liveHub, 5);

		clock.at = 5000;
		await sendTimes(liveHub, 2);

		expect(state.publishes).toBe(6);
	});
});

describe("liveHubRedisCreate send cancellation", () => {
	it("aborts the publish when Redis does not answer in time, and leaves it alone otherwise", async () => {
		using _warn = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "warn",
		});
		await timersHurried(async () => {
			const { client, state } = fakeRedisClientCreate();
			state.failing = false;
			const liveHub = liveHubRedisCreate({ redisClient: client });
			await liveHub.send("foo", update);
			expect(state.signals.map((signal) => signal.aborted)).toEqual([false]);

			client.publish = () => new Promise<never>(() => undefined);
			await liveHub.send("foo", update);

			expect(state.signals.map((signal) => signal.aborted)).toEqual([
				false,
				true,
			]);
		});
	});
});

describe("liveHubRedisCreate subscriber errors", () => {
	it("logs them once per 30 s, with how many went unlogged", async () => {
		using errors = loggerTestRecord({
			logger: liveLoggerDefault(),
			method: "error",
		});
		const clock = { at: 0 };
		const { client } = fakeRedisClientCreate();
		const listeners: ((err: unknown) => void)[] = [];
		const subscriber = {
			...client,
			on: (event: string, listener: (err: unknown) => void) => {
				if (event === "error") listeners.push(listener);
				return subscriber;
			},
		};
		await using liveHub = liveHubRedisCreate({
			now: () => clock.at,
			redisClient: { ...client, duplicate: () => subscriber },
		});
		await liveHubStreams(liveHub, "test").listen({
			channel: "foo",
			id: "foo_1",
			listener: () => undefined,
			resync: () => undefined,
		});
		const fail = () => {
			for (const listener of listeners) listener(new Error("Redis down"));
		};

		for (let i = 0; i < 5; i += 1) fail();
		expect(errors.calls).toHaveLength(1);

		clock.at = 30_000;
		fail();

		expect(errors.calls).toHaveLength(2);
		expect(errors.calls[1]?.[0]).toEqual({
			err: new Error("Redis down"),
			unlogged: 4,
		});
	});
});
