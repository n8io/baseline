import { redisClientCreate } from "@n8io/baseline-redis";
import { Hono } from "hono";
import { rateLimiter } from "hono-rate-limiter";
import { describe, expect, inject, it, onTestFinished } from "vitest";
import { rateLimitStoreRedisCreate } from "./rate-limit-store-redis.ts";

const appCreate = async (prefix: string) => {
	const redis = await redisClientCreate({ url: inject("integrationCacheUrl") });
	onTestFinished(async () => {
		await redis.close().catch(() => undefined);
	});
	const app = new Hono().use(
		rateLimiter({
			keyGenerator: () => "caller",
			limit: 2,
			standardHeaders: "draft-7",
			store: rateLimitStoreRedisCreate({ prefix, redis }),
		}),
	);
	app.get("/", (c) => c.text("ok"));
	return { app, redis };
};

describe("rateLimitStoreRedisCreate", () => {
	it("counts in Redis, so a second Server instance shares the count", async () => {
		const first = await appCreate("rl:test-shared:");
		const second = await appCreate("rl:test-shared:");

		const statuses = [
			(await first.app.request("/")).status,
			(await second.app.request("/")).status,
			(await first.app.request("/")).status,
		];

		expect(statuses).toEqual([200, 200, 429]);
	});

	it("sets the RateLimit headers from the Redis count", async () => {
		const { app } = await appCreate("rl:test-headers:");

		const res = await app.request("/");

		expect(res.headers.get("ratelimit")).toMatch(
			/^limit=2, remaining=1, reset=(59|60)$/,
		);
	});

	it("limits per process while Redis is unreachable, never unlimited", async () => {
		const { app, redis } = await appCreate("rl:test-down:");
		redis.destroy();

		expect([
			(await app.request("/")).status,
			(await app.request("/")).status,
			(await app.request("/")).status,
		]).toEqual([200, 200, 429]);
	});
});
