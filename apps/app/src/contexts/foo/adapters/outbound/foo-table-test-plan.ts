import type { postgresPoolCreate } from "@n8io/baseline-postgres";

/**
 * The plan of a statement with sequential scans, bitmap scans and sorts off, so a sort that has an
 * index shows it whatever the size of the table: the plan has no way to order but the index.
 * SET LOCAL ends with the transaction.
 */
export const fooTableTestPlan = async (
	pgPool: ReturnType<typeof postgresPoolCreate>,
	statement: { params: unknown[]; sql: string },
): Promise<string> => {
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
