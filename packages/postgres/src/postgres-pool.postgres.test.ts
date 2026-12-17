import { describe, expect, it } from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import { postgresPoolCreate } from "./index.ts";

describe("postgresPoolCreate", () => {
	it("cancels a query longer than queryTimeoutMs on the server and still serves the next one", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: await postgresTestDatabaseCreate(),
			max: 1,
			queryTimeoutMs: 200,
		});

		await expect(pgPool.query("SELECT pg_sleep(5)")).rejects.toThrow(
			"canceling statement due to statement timeout",
		);
		const { rows: running } = await pgPool.query<{ count: number }>(
			"SELECT count(*)::int AS count FROM pg_stat_activity WHERE query LIKE '%pg_sleep(5)%' AND pid <> pg_backend_pid()",
		);

		expect(running).toEqual([{ count: 0 }]);
		const started = Date.now();
		const { rows } = await pgPool.query<{ one: number }>("SELECT 1 AS one");

		expect(rows).toEqual([{ one: 1 }]);
		expect(Date.now() - started).toBeLessThan(2_000);
	});

	it("destroy closes a connection a caller still holds instead of waiting for it", async () => {
		const pgPool = postgresPoolCreate({
			databaseUrl: await postgresTestDatabaseCreate(),
			max: 1,
		});
		const held = await pgPool.connect();
		const stuck = held.query("SELECT pg_sleep(30)");
		const rejected = expect(stuck).rejects.toThrow();

		await pgPool.destroy();
		await rejected;

		await expect(pgPool.query("SELECT 1")).rejects.toThrow();
	});

	it("connects to Postgres 18", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: await postgresTestDatabaseCreate(),
		});

		const { rows } = await pgPool.query<{ server_version_num: string }>(
			"SHOW server_version_num",
		);

		expect(Number(rows[0]?.server_version_num)).toBeGreaterThanOrEqual(180_000);
	});
});
