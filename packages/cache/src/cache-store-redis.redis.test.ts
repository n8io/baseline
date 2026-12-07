// The shared Redis global setup starts the Redis these tests use (vitest.config.ts).
/// <reference path="../../../test/redis/redis-global-setup.ts" />
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "redis";
import {
	afterAll,
	beforeAll,
	describe,
	expect,
	inject,
	it,
	onTestFinished,
} from "vitest";
import { z } from "zod";
import { cacheStoreContract } from "./cache-store.contract.ts";
import { type Cache, cacheCreate, cacheStoreRedisCreate } from "./index.ts";

describe("cacheStoreRedisCreate on Redis", () => {
	// node-redis exits the process on an unlistened error event.
	const redisClient = createClient({ url: inject("redisUrl") }).on(
		"error",
		() => undefined,
	);

	beforeAll(async () => {
		await redisClient.connect();
	});

	afterAll(async () => {
		await redisClient.close();
	});

	cacheStoreContract(() => cacheStoreRedisCreate({ redisClient }), sleep);

	// Stops Redis answering for 3 s, or until the test ends.
	const redisPause = async (): Promise<void> => {
		const pauser = createClient({ url: inject("redisUrl") }).on(
			"error",
			() => undefined,
		);
		await pauser.connect();
		onTestFinished(async () => {
			await pauser.clientUnpause();
			await pauser.close();
		});
		await pauser.clientPause(3000);
	};

	it("an invalidate leaves a tombstone with a 5 s TTL that blocks fills", async () => {
		const prefix = `test-${crypto.randomUUID()}`;
		const cache = cacheCreate(cacheStoreRedisCreate({ redisClient }), {
			prefix,
			schema: z.string(),
		});
		await cache.invalidate("foo_1");
		await cache.fill("foo_1", "First");
		const pttl = await redisClient.pTTL(`${prefix}:foo_1`);
		expect(pttl).toBeGreaterThan(4000);
		expect(pttl).toBeLessThanOrEqual(5000);
		expect(await cache.get("foo_1")).toBeUndefined();
	});

	it("writes <prefix>:<id> with a 60 s TTL by default", async () => {
		const prefix = `test-${crypto.randomUUID()}`;
		await cacheCreate(cacheStoreRedisCreate({ redisClient }), {
			prefix,
			schema: z.string(),
		}).fill("foo_1", "First");
		expect(await redisClient.get(`${prefix}:foo_1`)).toBe('"First"');
		const pttl = await redisClient.pTTL(`${prefix}:foo_1`);
		expect(pttl).toBeGreaterThan(59_000);
		expect(pttl).toBeLessThanOrEqual(60_000);
	});

	// A Redis that takes a command and does not answer: each call gives up
	// within 1 s (node-redis's own timeout stops once a command is sent) and
	// the cache carries on without it.
	it.each([
		["get", (cache: Cache<string>) => cache.get("foo_1")],
		["fill", (cache: Cache<string>) => cache.fill("foo_1", "First")],
		["invalidate", (cache: Cache<string>) => cache.invalidate("foo_1")],
	])("%s resolves within 1 s when Redis does not answer", async (_, call) => {
		const cache = cacheCreate(cacheStoreRedisCreate({ redisClient }), {
			prefix: "pause",
			schema: z.string(),
		});
		await redisPause();
		const started = Date.now();
		expect(await call(cache)).toBeUndefined();
		const elapsed = Date.now() - started;
		expect(elapsed).toBeGreaterThanOrEqual(950);
		expect(elapsed).toBeLessThan(1500);
	});

	it('with onStoreError "throw" a call fails within 1 s when Redis does not answer', async () => {
		const cache = cacheCreate(cacheStoreRedisCreate({ redisClient }), {
			onStoreError: "throw",
			prefix: "pause",
			schema: z.string(),
		});
		await redisPause();
		const started = Date.now();
		await expect(cache.get("foo_1")).rejects.toThrow(
			expect.objectContaining({
				message: "Redis did not answer within 1000 ms",
				name: "TimeoutError",
			}),
		);
		expect(Date.now() - started).toBeLessThan(1500);
	});

	it("a Redis that is gone is a miss on get, and fill and invalidate resolve", async () => {
		const gone = createClient({ url: inject("redisUrl") }).on(
			"error",
			() => undefined,
		);
		await gone.connect();
		gone.destroy();
		const cache = cacheCreate(cacheStoreRedisCreate({ redisClient: gone }), {
			prefix: "gone",
			schema: z.string(),
		});

		expect(await cache.get("foo_1")).toBeUndefined();
		expect(await cache.fill("foo_1", "First")).toBeUndefined();
		expect(await cache.invalidate("foo_1")).toBeUndefined();
	});
});
