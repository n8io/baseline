import { describe, expect, it } from "vitest";
import { z } from "zod";
import { cacheCreate, cacheStoreRedisCreate } from "./index.ts";

// A Redis client that fails every call, and counts the calls it was given.
const clientFailing = () => {
	const calls = { count: 0 };
	const fail = async (): Promise<never> => {
		calls.count += 1;
		throw new Error("Redis is down");
	};
	const commands = { get: fail, set: fail };
	return { calls, withAbortSignal: () => commands };
};

// A Redis client whose commands never answer, and records the signal each was given.
const clientHung = () => {
	const signals: AbortSignal[] = [];
	const hung = () => new Promise<never>(() => undefined);
	return {
		signals,
		withAbortSignal: (signal: AbortSignal) => {
			signals.push(signal);
			return { get: hung, set: hung };
		},
	};
};

// A Redis client that answers at once, and records the signal each command was given.
const clientAnswering = () => {
	const signals: AbortSignal[] = [];
	return {
		signals,
		withAbortSignal: (signal: AbortSignal) => {
			signals.push(signal);
			return { get: async () => "x", set: async () => "OK" };
		},
	};
};

// Runs `body` with every timer firing on the next tick, so a 1 s command timeout passes at once.
const timersHurried = async (body: () => Promise<void>): Promise<void> => {
	const real = globalThis.setTimeout;
	globalThis.setTimeout = ((run: () => void) =>
		real(run, 0)) as unknown as typeof setTimeout;
	try {
		await body();
	} finally {
		globalThis.setTimeout = real;
	}
};

describe("cacheStoreRedisCreate breaker", () => {
	const entry = { json: '"x"', key: "foo:1", ttlMs: 1000 };

	it("skips Redis after 5 failures in a row, until the cool-down ends", async () => {
		const clock = { at: 0 };
		const client = clientFailing();
		const store = cacheStoreRedisCreate({
			now: () => clock.at,
			redisClient: client,
		});

		for (let call = 0; call < 5; call += 1) {
			await expect(store.get("foo:1")).rejects.toThrow("Redis is down");
		}
		expect(client.calls.count).toBe(5);

		await expect(store.get("foo:1")).rejects.toThrow(
			expect.objectContaining({ name: "BreakerOpenError" }),
		);
		await expect(store.set(entry)).rejects.toThrow(
			expect.objectContaining({ name: "BreakerOpenError" }),
		);
		await expect(store.setIfAbsent(entry)).rejects.toThrow(
			expect.objectContaining({ name: "BreakerOpenError" }),
		);
		expect(client.calls.count).toBe(5);

		// Cool-down over: one probe reaches Redis.
		clock.at = 5000;
		await expect(store.get("foo:1")).rejects.toThrow("Redis is down");
		expect(client.calls.count).toBe(6);
	});

	it("a Cache on the open store reads a miss without calling Redis", async () => {
		const client = clientFailing();
		const store = cacheStoreRedisCreate({ redisClient: client });
		for (let call = 0; call < 5; call += 1) {
			await store.get("foo:1").catch(() => undefined);
		}
		const cache = cacheCreate(store, {
			logger: { warn: () => undefined },
			prefix: "foo",
			schema: z.string(),
		});

		expect(await cache.get("1")).toBeUndefined();
		await cache.fill("1", "x");
		await cache.invalidate("1");
		expect(client.calls.count).toBe(5);
	});
});

describe("cacheStoreRedisCreate cancellation", () => {
	const entry = { json: '"x"', key: "foo:1", ttlMs: 1000 };

	it("aborts the command's signal when Redis does not answer in time", async () => {
		await timersHurried(async () => {
			const client = clientHung();
			const store = cacheStoreRedisCreate({ redisClient: client });

			const errors = await Promise.all(
				[store.get("foo:1"), store.set(entry), store.setIfAbsent(entry)].map(
					(call) => call.catch((error: unknown) => error),
				),
			);

			for (const error of errors) {
				expect(error).toHaveProperty("name", "TimeoutError");
			}
			expect(client.signals).toHaveLength(3);
			for (const signal of client.signals) expect(signal.aborted).toBe(true);
		});
	});

	it("leaves the signal alone when Redis answers", async () => {
		const client = clientAnswering();
		const store = cacheStoreRedisCreate({ redisClient: client });

		expect(await store.get("foo:1")).toBe("x");
		await store.set(entry);
		await store.setIfAbsent(entry);

		expect(client.signals).toHaveLength(3);
		for (const signal of client.signals) expect(signal.aborted).toBe(false);
	});
});
