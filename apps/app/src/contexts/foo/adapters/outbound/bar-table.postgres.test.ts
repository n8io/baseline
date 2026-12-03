import { idCreate } from "@n8io/baseline-id";
import {
	postgresDatabaseCreate,
	postgresKeysetCreate,
	postgresPoolCreate,
} from "@n8io/baseline-postgres";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "../../../../../test/integration/integration-database.ts";
import { bar } from "./bar-table.ts";

const { databaseUrl, drop } = await integrationDatabaseCreate();
const pgPool = postgresPoolCreate({ databaseUrl, max: 2 });
const db = postgresDatabaseCreate(pgPool);

afterAll(async () => {
	await pgPool.end();
	await drop();
});

// The plan of a statement with sequential scans, bitmap scans and sorts off, so a sort that has an
// index shows it whatever the size of the table: the plan has no way to order but the index.
// SET LOCAL ends with the transaction.
const planOf = async (statement: {
	params: unknown[];
	sql: string;
}): Promise<string> => {
	const client = await pgPool.connect();
	try {
		await client.query("BEGIN");
		await client.query("SET LOCAL enable_seqscan = off");
		await client.query("SET LOCAL enable_bitmapscan = off");
		await client.query("SET LOCAL enable_sort = off");
		const { rows } = await client.query<{ "QUERY PLAN": unknown }>(
			`EXPLAIN (FORMAT JSON) ${statement.sql}`,
			statement.params,
		);
		await client.query("ROLLBACK");
		return JSON.stringify(rows[0]?.["QUERY PLAN"]);
	} finally {
		client.release();
	}
};

describe("bar table indexes", () => {
	it.each([false, true])(
		"reads an index for a foo's bars, after a cursor %s",
		async (paged) => {
			const keyset = postgresKeysetCreate({
				after: paged
					? { id: idCreate("bar"), values: ["2026-11-03T00:00:00.000Z"] }
					: null,
				idColumn: bar.id,
				sorts: [{ column: bar.createdAt, descending: false, kind: "date" }],
			});
			const query = db
				.select()
				.from(bar)
				.where(and(eq(bar.fooId, idCreate("foo")), keyset.where))
				.orderBy(...keyset.orderBy)
				.limit(51)
				.toSQL();
			const plan = await planOf(query);

			expect(plan).toContain('"Index Name":"bar_foo_id_created_at_id_idx"');
			expect(plan).not.toContain('"Node Type":"Sort"');
		},
	);
});
