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
	return { calls, get: fail, set: fail };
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
