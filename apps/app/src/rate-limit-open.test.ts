import { randomBytes } from "node:crypto";
import { type Actor, authnCreate } from "@n8io/baseline-authn";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import { authnServerMiddlewareCreate } from "@n8io/baseline-authn-server";
import { httpErrorHandle } from "@n8io/baseline-http";
import { Hono, type MiddlewareHandler } from "hono";
import { describe, expect, it } from "vitest";
import { rateLimitOpen } from "./rate-limit-open.ts";

const alice: Actor = { id: "alice", kind: "user", scopes: [] };
const bob: Actor = { id: "bob", kind: "user", scopes: [] };

// The routes the Server limits, with the Actor a header names standing in for the bearer middleware.
const appCreate = (limits: { api: number; auth: number; proxies?: number }) => {
	const rateLimits = rateLimitOpen({
		apiPerMinute: limits.api,
		authPerMinute: limits.auth,
		proxies: limits.proxies ?? 0,
	});
	const app = new Hono();
	app.onError(httpErrorHandle);
	app.use("/auth/*", rateLimits.auth);
	app.use("/api/*", async (c, next) => {
		const name = c.req.header("x-actor");
		c.set("actor", name === "alice" ? alice : name === "bob" ? bob : undefined);
		await next();
	});
	app.use("/api/*", rateLimits.api);
	app.get("/auth/sign-in", (c) => c.text("ok"));
	app.get("/api/v1/items", (c) => c.text("ok"));
	return app;
};

const statuses = async (
	app: Hono,
	path: string,
	count: number,
	init: RequestInit = {},
) => {
	const out: number[] = [];
	for (let sent = 0; sent < count; sent += 1) {
		out.push((await app.request(path, init)).status);
	}
	return out;
};

describe("rateLimitOpen", () => {
	it("answers 429 RateLimited as a problem, with RateLimit headers, past the limit", async () => {
		const app = appCreate({ api: 100, auth: 2 });
		await statuses(app, "/auth/sign-in", 2);

		const res = await app.request("/auth/sign-in");

		expect(res.status).toBe(429);
		expect(res.headers.get("content-type")).toBe("application/problem+json");
		expect(res.headers.get("ratelimit-policy")).toBe("2;w=60");
		expect(res.headers.get("ratelimit")).toMatch(
			/^limit=2, remaining=0, reset=\d+$/,
		);
		expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
		expect(await res.json()).toStrictEqual({
			code: "RateLimited",
			status: 429,
			title: "Too Many Requests",
			type: "urn:baseline:problem:rate-limited",
		});
	});

	it("sends the RateLimit headers on an answer inside the limit", async () => {
		const res = await appCreate({ api: 100, auth: 2 }).request("/auth/sign-in");

		expect(res.status).toBe(200);
		expect(res.headers.get("ratelimit")).toMatch(
			/^limit=2, remaining=1, reset=\d+$/,
		);
	});

	it("counts the API per Actor, so one Actor cannot spend another's requests", async () => {
		const app = appCreate({ api: 2, auth: 100 });

		const aliceSent = await statuses(app, "/api/v1/items", 3, {
			headers: { "x-actor": "alice" },
		});
		const bobSent = await statuses(app, "/api/v1/items", 1, {
			headers: { "x-actor": "bob" },
		});

		expect(aliceSent).toEqual([200, 200, 429]);
		expect(bobSent).toEqual([200]);
	});

	it("counts an anonymous API caller per IP, and /auth separately from /api", async () => {
		const app = appCreate({ api: 1, auth: 100, proxies: 1 });
		const from = (ip: string) => ({ headers: { "x-forwarded-for": ip } });

		expect(await statuses(app, "/api/v1/items", 2, from("1.1.1.1"))).toEqual([
			200, 429,
		]);
		expect(await statuses(app, "/api/v1/items", 1, from("2.2.2.2"))).toEqual([
			200,
		]);
		expect(await statuses(app, "/auth/sign-in", 1, from("1.1.1.1"))).toEqual([
			200,
		]);
	});

	it("does not let a caller pick its IP with X-Forwarded-For when no proxy is trusted", async () => {
		const app = appCreate({ api: 100, auth: 2 });
		const forged = (ip: string) => ({ headers: { "x-forwarded-for": ip } });

		const sent = [
			...(await statuses(app, "/auth/sign-in", 1, forged("1.1.1.1"))),
			...(await statuses(app, "/auth/sign-in", 1, forged("2.2.2.2"))),
			...(await statuses(app, "/auth/sign-in", 1, forged("3.3.3.3"))),
		];

		expect(sent).toEqual([200, 200, 429]);
	});

	it("counts in the store it is given", async () => {
		const counted: string[] = [];
		const rateLimits = rateLimitOpen({
			apiPerMinute: 1,
			authPerMinute: 1,
			proxies: 0,
			storeCreate: (prefix) => ({
				decrement: () => undefined,
				increment: (key) => {
					counted.push(`${prefix}${key}`);
					return { resetTime: new Date(Date.now() + 60_000), totalHits: 1 };
				},
				resetKey: () => undefined,
			}),
		});
		const app = new Hono().use("/auth/*", rateLimits.auth);
		app.get("/auth/sign-in", (c) => c.text("ok"));

		await app.request("/auth/sign-in");

		expect(counted).toEqual(["rl:auth:ip:unknown"]);
	});
});

// The API limiter counts each arrival, before the route runs and whatever it answers. A replayed POST and a
// refused POST each take a count, so the counter runs ahead of the posts a route accepts. These pin that.
const arrivalsApp = (limit: number) => {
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
		const app = arrivalsApp(10);
		await app.request("/api/v1/fail", { method: "POST" });
		const next = await app.request("/api/v1/scores", { method: "POST" });
		expect(next.headers.get("ratelimit")).toMatch(/remaining=8,/);
	});

	it("counts a replayed POST twice, once per arrival", async () => {
		const app = arrivalsApp(10);
		await app.request("/api/v1/scores", { method: "POST" });
		await app.request("/api/v1/scores", { method: "POST" });
		const third = await app.request("/api/v1/scores", { method: "POST" });
		expect(third.headers.get("ratelimit")).toMatch(/remaining=7,/);
	});

	it("keeps counting refused POSTs, so a full window stays full", async () => {
		const app = arrivalsApp(2);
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

// The refused limiter in front of an app, so each case sets its own bearer check.
const refusedAppCreate = (check: MiddlewareHandler) => {
	const rateLimits = rateLimitOpen({
		apiPerMinute: 2,
		authPerMinute: 1000,
		proxies: 0,
	});
	const app = new Hono();
	app.onError(httpErrorHandle);
	app.use("/api/v1/*", rateLimits.refused);
	app.use("/api/v1/*", check);
	return app;
};

describe("rateLimitOpen refused", () => {
	it("counts a 401 from the bearer check against the IP, before the check runs", async () => {
		const app = refusedAppCreate(async (c) =>
			c.json({ code: "Unauthorized" }, 401),
		);

		expect(
			await statuses(app, "/api/v1/anything", 3, {
				headers: { authorization: "Bearer forged" },
			}),
		).toEqual([401, 401, 429]);
	});

	it("does not count a 403 for a known Actor that lacks a scope against the refused limit", async () => {
		const app = refusedAppCreate(async (c) => {
			c.set("actor", alice);
			return c.json({ code: "Forbidden" }, 403);
		});

		expect(
			await statuses(app, "/api/v1/anything", 4, {
				headers: { authorization: "Bearer scopeless" },
			}),
		).toEqual([403, 403, 403, 403]);
	});

	it("does not count a valid request against the refused limit", async () => {
		const app = refusedAppCreate(async (c) => c.json({ ok: true }));

		expect(
			await statuses(app, "/api/v1/anything", 4, {
				headers: { authorization: "Bearer good" },
			}),
		).toEqual([200, 200, 200, 200]);
	});
});

// The real bearer middleware with an Actor lookup that refuses the person: the 403 has no Actor, so it counts.
describe("rateLimitOpen refused with a real bearer check", () => {
	it("counts a 403 the Actor lookup gives, then blocks that IP", async () => {
		const audience = "http://app.localhost/api";
		const authn = await authnCreate({
			actorFromClaims: (claims) => ({
				id: String(claims["sub"]),
				kind: "user",
				scopes: [],
			}),
			actorLookup: async () => ({ refused: "no-account" }),
			audience,
			clientId: "test",
			clientSecret: "test",
			issuerUrl: "memory://",
			memoryIssuerAllowed: true,
			origin: "http://app.localhost",
			secret: randomBytes(32).toString("base64url"),
		});
		const token = await authnTestTokenCreate({ actor: alice, authn });
		const rateLimits = rateLimitOpen({
			apiPerMinute: 1,
			authPerMinute: 1000,
			proxies: 0,
		});
		const app = new Hono();
		app.onError(httpErrorHandle);
		app.use("/api/v1/*", rateLimits.refused);
		app.use(
			"/api/v1/*",
			authnServerMiddlewareCreate(authn, { source: "bearer" }),
		);
		app.get("/api/v1/anything", (c) => c.json({ ok: true }));

		expect(
			await statuses(app, "/api/v1/anything", 2, {
				headers: { authorization: `Bearer ${token}` },
			}),
		).toEqual([403, 429]);
	});
});
