import { err, ok } from "@n8io/baseline-result";
import { inArray, sql } from "drizzle-orm";
import { integer, pgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	type PostgresPool,
	postgresBatchRun,
	postgresDatabaseCreate,
	postgresPoolCreate,
} from "./index.ts";

const fooTable = pgTable("foo", { id: integer().primaryKey() });

let pgPool: PostgresPool;

const count = async (): Promise<number> =>
	Number(
		(await pgPool.query<{ n: string }>("SELECT count(*) AS n FROM foo")).rows[0]
			?.n,
	);

beforeAll(async () => {
	pgPool = postgresPoolCreate({
		databaseUrl: await postgresTestDatabaseCreate(),
	});
	await pgPool.query("CREATE TABLE foo (id serial PRIMARY KEY)");
});

beforeEach(async () => {
	await pgPool.query("TRUNCATE foo RESTART IDENTITY");
	await pgPool.query("INSERT INTO foo SELECT FROM generate_series(1, 2500)");
});

afterAll(async () => {
	await pgPool.end();
});

describe("postgresBatchRun", () => {
	it("deletes 2,500 rows in 3 batches of 1,000, each in its own transaction", async () => {
		const txids: string[] = [];
		const result = await postgresBatchRun({
			batch: async ({ limit, pgClient }) => {
				const deleted = await pgClient.query(
					"DELETE FROM foo WHERE id IN (SELECT id FROM foo ORDER BY id LIMIT $1)",
					[limit],
				);
				const { rows } = await pgClient.query<{ id: string }>(
					"SELECT txid_current() AS id",
				);
				txids.push(rows[0]?.id ?? "");
				return ok(deleted.rowCount ?? 0);
			},
			pgPool,
		});

		expect(result).toEqual(ok({ aborted: false, batches: 3, total: 2500 }));
		expect(new Set(txids).size).toBe(3);
		expect(await count()).toBe(0);
	});

	it("runs through a Drizzle database on the batch's client", async () => {
		const result = await postgresBatchRun({
			batch: async ({ limit, pgClient }) => {
				const deleted = await postgresDatabaseCreate(pgClient)
					.delete(fooTable)
					.where(inArray(fooTable.id, sql`(SELECT id FROM foo LIMIT ${limit})`))
					.returning({ id: fooTable.id });
				return ok(deleted.length);
			},
			batchSize: 1_250,
			pgPool,
		});

		expect(result).toEqual(ok({ aborted: false, batches: 3, total: 2500 }));
	});

	it("stops before the next batch once the signal aborts, keeping finished batches", async () => {
		const controller = new AbortController();
		const result = await postgresBatchRun({
			batch: async ({ limit, pgClient }) => {
				const deleted = await pgClient.query(
					"DELETE FROM foo WHERE id IN (SELECT id FROM foo LIMIT $1)",
					[limit],
				);
				controller.abort();
				return ok(deleted.rowCount ?? 0);
			},
			pgPool,
			signal: controller.signal,
		});

		expect(result).toEqual(ok({ aborted: true, batches: 1, total: 1000 }));
		expect(await count()).toBe(1500);
	});

	it("rolls back a failing batch, returns its err and keeps earlier batches", async () => {
		const calls: number[] = [];
		const result = await postgresBatchRun({
			batch: async ({ limit, pgClient }) => {
				calls.push(limit);
				await pgClient.query(
					"DELETE FROM foo WHERE id IN (SELECT id FROM foo LIMIT $1)",
					[limit],
				);
				return calls.length === 2 ? err("FooBatchFailed") : ok(limit);
			},
			pgPool,
		});

		expect(result).toEqual(err("FooBatchFailed"));
		expect(await count()).toBe(1500);
	});
});
