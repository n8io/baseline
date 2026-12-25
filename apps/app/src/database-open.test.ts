import pg from "pg";
import { describe, expect, it } from "vitest";
import { databaseOpen } from "./database-open.ts";

// A pool connects on first use, so nothing is dialed.
const poolMax = async ({
	poolMax,
	role,
}: {
	poolMax?: number;
	role: "publisher" | "worker";
}) => {
	const opened = databaseOpen({
		poolMax: poolMax ?? null,
		role,
		url: "postgres://localhost/app",
	});
	if (opened.database === "memory") throw new Error("expected a pool");
	await using pgPool = opened.database;
	if (!(pgPool instanceof pg.Pool)) throw new Error("expected a pg pool");
	// The queue sizes its concurrency from poolMax, so it must be the pool's own max, as before.
	expect(opened.poolMax).toBe(pgPool.options.max);
	return opened.poolMax;
};

describe("databaseOpen", () => {
	it("sizes the pool at 10 for the Server and 5 for the Worker", async () => {
		expect(await poolMax({ role: "publisher" })).toBe(10);
		expect(await poolMax({ role: "worker" })).toBe(5);
	});

	it("returns a memory database with the poolMax it would have sized", () => {
		expect(databaseOpen({ role: "worker", url: "memory://" })).toEqual({
			database: "memory",
			poolMax: 5,
		});
	});

	it("sizes the pool from poolMax for the Server and the Worker", async () => {
		expect(await poolMax({ poolMax: 3, role: "publisher" })).toBe(3);
		expect(await poolMax({ poolMax: 3, role: "worker" })).toBe(3);
	});
	it("lets a Project set how long a connection may take to open, 3 s by default", async () => {
		const timeoutOf = async (connectTimeoutMs?: number) => {
			const opened = databaseOpen({
				connectTimeoutMs: connectTimeoutMs ?? null,
				role: "publisher",
				url: "postgres://localhost/app",
			});
			if (opened.database === "memory") throw new Error("expected a pool");
			await using pgPool = opened.database;
			if (!(pgPool instanceof pg.Pool)) throw new Error("expected a pg pool");
			return pgPool.options.connectionTimeoutMillis;
		};

		expect(await timeoutOf()).toBe(3_000);
		expect(await timeoutOf(15_000)).toBe(15_000);
	});
});
