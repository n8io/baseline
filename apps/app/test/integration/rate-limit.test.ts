import { randomInt } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	type ProductionServer,
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

// The rate limits against the production build: one Server on real Redis behind a trusted proxy,
// one on the memory store with no proxy trusted, so the Node socket's address counts. The unit tests
// cover the middleware itself. Redis is shared with other test files and keeps a count for a minute:
// every Server's readiness probe signs in from 127.0.0.1, so the low limit is on /api, never /auth,
// and the proxy's clients get addresses no other run used.
let behindProxy: ProductionServer;
let direct: ProductionServer;

// The two Servers boot side by side, so the hook waits for one boot, not two.
beforeAll(async () => {
	const limits = {
		RATE_LIMIT_API_PER_MINUTE: "2",
		RATE_LIMIT_AUTH_PER_MINUTE: "1000",
	};
	[behindProxy, direct] = await Promise.all([
		productionServerStart({
			databaseUrl: "memory://",
			env: { ...limits, TRUSTED_PROXY_COUNT: "1" },
		}),
		productionServerStart({
			databaseUrl: "memory://",
			env: {
				CACHE_URL: "memory://",
				RATE_LIMIT_API_PER_MINUTE: "2",
				RATE_LIMIT_AUTH_PER_MINUTE: "1000",
			},
		}),
	]);
}, productionServerBootMs);

afterAll(async () => {
	await Promise.all([behindProxy?.stop(), direct?.stop()]);
});

const apiRead = (server: ProductionServer, forwardedFor: string) =>
	fetch(new URL("/api/v1/anything", server.url).href, {
		headers: { "x-forwarded-for": forwardedFor },
	});

const clientIp = (): string => `198.51.${randomInt(256)}.${randomInt(256)}`;

describe("the rate limits", () => {
	it("counts a trusted proxy's client IP, and answers 429 with headers past the limit", async () => {
		const client = clientIp();
		const otherClient = `203.0.${randomInt(256)}.${randomInt(256)}`;
		const statuses: number[] = [];
		for (let sent = 0; sent < 2; sent += 1) {
			statuses.push((await apiRead(behindProxy, client)).status);
		}
		const refused = await apiRead(behindProxy, client);
		const other = await apiRead(behindProxy, otherClient);

		expect(statuses).not.toContain(429);
		expect(refused.status).toBe(429);
		expect(refused.headers.get("content-type")).toBe(
			"application/problem+json",
		);
		expect(refused.headers.get("ratelimit-policy")).toBe("2;w=60");
		expect(refused.headers.get("ratelimit")).toMatch(/^limit=2, remaining=0,/);
		expect(refused.headers.get("retry-after")).toMatch(/^\d+$/);
		expect(await refused.json()).toMatchObject({
			code: "RateLimited",
			status: 429,
		});
		expect(other.status).not.toBe(429);
	});

	it("ignores X-Forwarded-For when no proxy is trusted: one caller, one count", async () => {
		const statuses: number[] = [];
		for (const ip of ["203.0.113.1", "203.0.113.2", "203.0.113.3"]) {
			const res = await fetch(new URL("/api/v1/anything", direct.url).href, {
				headers: { "x-forwarded-for": ip },
			});
			statuses.push(res.status);
		}

		expect(statuses).toEqual([401, 401, 429]);
	});
	it("counts a request with an invalid bearer token against its IP, so forged tokens get a 429", async () => {
		// A fresh address each run: the shared Redis keeps a count for a minute.
		const client = `198.51.100.${randomInt(1, 255)}`;
		const statuses: number[] = [];
		for (let i = 0; i < 3; i++) {
			const res = await fetch(
				new URL("/api/v1/anything", behindProxy.url).href,
				{
					headers: {
						authorization: "Bearer forged-token",
						"x-forwarded-for": client,
					},
				},
			);
			statuses.push(res.status);
		}

		expect(statuses).toEqual([401, 401, 429]);
	});
});
