import { httpRouterCreate } from "@n8io/baseline-http";
import { rateLimiter } from "hono-rate-limiter";
import { describe, expect, it } from "vitest";
import { rateLimitStoreRedisCreate } from "./rate-limit-store-redis.ts";

const down = () => Promise.reject(new Error("Redis is down"));

// A connection whose every command fails, as a Redis that went away does.
const redisDown = {
	decr: down,
	del: down,
	evalSha: down,
	scriptLoad: down,
};

const appCreate = (keyGenerator: () => string) => {
	const app = httpRouterCreate();
	const store = rateLimitStoreRedisCreate({
		prefix: "rl:test-down:",
		redis: redisDown,
	});
	app.use(rateLimiter({ keyGenerator, limit: 2, store }));
	app.get("/", (c) => c.text("ok"));
	return app;
};

describe("rateLimitStoreRedisCreate while Redis fails", () => {
	it("falls back to a limit in this process, not to no limit", async () => {
		const app = appCreate(() => "caller");

		const statuses: number[] = [];
		for (let request = 0; request < 3; request++) {
			statuses.push((await app.request("/")).status);
		}

		expect(statuses).toEqual([200, 200, 429]);
	});

	it("counts each key on its own", async () => {
		let key = "a";
		const app = appCreate(() => key);

		await app.request("/");
		await app.request("/");
		key = "b";

		expect((await app.request("/")).status).toBe(200);
	});
});
