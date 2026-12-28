import type { Actor } from "@n8io/baseline-authn";
import { Hono } from "hono";
import type { Store } from "hono-rate-limiter";
import { describe, expect, it } from "vitest";
import { rateLimitRefusedCreate } from "./rate-limit-refused.ts";

const alice: Actor = { id: "alice", kind: "user", scopes: [] };

// A shared count in the style of the Redis store: every process given it sees the same totals.
const sharedStore = (windowMs: number) => {
	const counts = new Map<string, number>();
	const store = {
		calls: 0,
		decrement: () => undefined,
		increment: (key: string) => {
			store.calls += 1;
			const totalHits = (counts.get(key) ?? 0) + 1;
			counts.set(key, totalHits);
			return { resetTime: new Date(Date.now() + windowMs), totalHits };
		},
		init: () => undefined,
		resetKey: (key: string) => {
			counts.delete(key);
		},
	};
	return store satisfies Store & { calls: number };
};

// One process: the limiter in front of a route that answers `status`, and counts the requests it reached.
const processCreate = ({
	limit = 2,
	maxBlocked = 10_000,
	status,
	store,
	windowMs = 60_000,
}: {
	limit?: number;
	maxBlocked?: number;
	status: 200 | 401 | 403;
	store?: Store | null;
	windowMs?: number;
}) => {
	const reached = { count: 0 };
	const app = new Hono();
	app.use(
		"/x",
		rateLimitRefusedCreate({
			keyGenerator: (c) => c.req.header("x-key") ?? "ip:test",
			limit,
			maxBlocked,
			onLimited: (c) => c.json({ code: "RateLimited" }, 429),
			store: store ?? null,
			windowMs,
		}),
	);
	app.get("/x", (c) => {
		reached.count += 1;
		if (c.req.header("x-actor") === "alice") c.set("actor", alice);
		return c.json({}, status);
	});
	return { app, reached };
};

const statusesOf = async (
	app: Hono,
	count: number,
	headers: Record<string, string> = {},
): Promise<number[]> => {
	const out: number[] = [];
	for (let sent = 0; sent < count; sent += 1) {
		out.push((await app.request("/x", { headers })).status);
	}
	return out;
};

describe("rateLimitRefusedCreate", () => {
	it("makes no store call for a success", async () => {
		const store = sharedStore(60_000);
		const { app } = processCreate({ status: 200, store });

		expect(await statusesOf(app, 4)).toEqual([200, 200, 200, 200]);
		expect(store.calls).toBe(0);
	});

	it("blocks a key once its refusals reach the limit, without reaching the route", async () => {
		const { app, reached } = processCreate({
			limit: 2,
			status: 401,
			store: sharedStore(60_000),
		});

		expect(await statusesOf(app, 3)).toEqual([401, 401, 429]);
		expect(reached.count).toBe(2);
	});

	it("counts a 403 that set no Actor, but not one for a known Actor's scope", async () => {
		const bare = processCreate({
			limit: 1,
			status: 403,
			store: sharedStore(60_000),
		});
		expect(await statusesOf(bare.app, 2)).toEqual([403, 429]);

		const known = processCreate({
			limit: 1,
			status: 403,
			store: sharedStore(60_000),
		});
		expect(await statusesOf(known.app, 3, { "x-actor": "alice" })).toEqual([
			403, 403, 403,
		]);
	});

	it("lets a key through again once its block's window has passed", async () => {
		const { app, reached } = processCreate({
			limit: 1,
			status: 401,
			store: sharedStore(1000),
			windowMs: 1000,
		});

		expect(await statusesOf(app, 2)).toEqual([401, 429]);
		await new Promise((resolve) => setTimeout(resolve, 1100));
		expect(await statusesOf(app, 1)).toEqual([401]);
		expect(reached.count).toBe(2);
	});

	it("blocks in every process that shares the count, once each has seen the limit", async () => {
		const store = sharedStore(60_000);
		const a = processCreate({ limit: 2, status: 401, store });
		const b = processCreate({ limit: 2, status: 401, store });

		expect(await statusesOf(a.app, 1)).toEqual([401]);
		expect(await statusesOf(b.app, 1)).toEqual([401]);
		// B's second refusal reaches the shared limit, so B blocks; A learns of it on its next refusal.
		expect(await statusesOf(a.app, 1)).toEqual([401]);
		expect(await statusesOf(b.app, 1)).toEqual([429]);
		expect(await statusesOf(a.app, 1)).toEqual([429]);
	});

	it("drops the oldest block once the process holds its maximum", async () => {
		const { app, reached } = processCreate({
			limit: 1,
			maxBlocked: 1,
			status: 401,
			store: sharedStore(60_000),
		});

		expect(await statusesOf(app, 1, { "x-key": "a" })).toEqual([401]);
		expect(await statusesOf(app, 1, { "x-key": "b" })).toEqual([401]);
		expect(await statusesOf(app, 1, { "x-key": "a" })).toEqual([401]);
		expect(reached.count).toBe(3);
	});
});
