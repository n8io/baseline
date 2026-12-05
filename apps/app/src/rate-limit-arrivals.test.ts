import { httpErrorHandle } from "@n8io/baseline-http";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { rateLimitOpen } from "./rate-limit-open.ts";

// The API limiter counts each arrival, before the route runs and whatever it answers. A replayed POST and a
// refused POST each take a count, so the counter runs ahead of the posts a route accepts. These pin that.
const appCreate = (limit: number) => {
	const rateLimits = rateLimitOpen({
		apiPerMinute: limit,
		authPerMinute: 20,
		proxies: 0,
	});
	const app = new Hono();
	app.onError(httpErrorHandle);
	app.use("/api/*", rateLimits.api);
	app.post("/api/v1/scores", (c) => c.text("ok"));
	app.post("/api/v1/fail", () => {
		throw new Error("boom");
	});
	return app;
};

describe("API limiter counts arrivals", () => {
	it("counts a POST the route fails on", async () => {
		const app = appCreate(10);
		await app.request("/api/v1/fail", { method: "POST" });
		const next = await app.request("/api/v1/scores", { method: "POST" });
		expect(next.headers.get("ratelimit")).toMatch(/remaining=8,/);
	});

	it("counts a replayed POST twice, once per arrival", async () => {
		const app = appCreate(10);
		await app.request("/api/v1/scores", { method: "POST" });
		await app.request("/api/v1/scores", { method: "POST" });
		const third = await app.request("/api/v1/scores", { method: "POST" });
		expect(third.headers.get("ratelimit")).toMatch(/remaining=7,/);
	});

	it("keeps counting refused POSTs, so a full window stays full", async () => {
		const app = appCreate(2);
		const statuses = [];
		for (let i = 0; i < 4; i += 1) {
			statuses.push(
				(await app.request("/api/v1/scores", { method: "POST" })).status,
			);
		}
		expect(statuses).toEqual([200, 200, 429, 429]);
		const after = await app.request("/api/v1/scores", { method: "POST" });
		expect(after.headers.get("ratelimit")).toMatch(/remaining=0,/);
	});
});
