import { idCreate } from "@n8io/baseline-id";
import {
	postgresDatabaseCreate,
	postgresKeysetCreate,
	postgresPoolCreate,
} from "@n8io/baseline-postgres";
import { afterAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "../../../../../test/integration/integration-database.ts";
import { foo } from "./foo-table.ts";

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

const sorts = [
	{ column: foo.name, index: "foo_name_c_id_idx", kind: "text", value: "m" },
	{
		column: foo.createdAt,
		index: "foo_created_at_id_idx",
		kind: "date",
		value: "2026-11-03T00:00:00.000Z",
	},
	{
		column: foo.updatedAt,
		index: "foo_updated_at_id_idx",
		kind: "date",
		value: "2026-11-03T00:00:00.000Z",
	},
] as const;

describe("foo table indexes", () => {
	it.each(
		sorts.flatMap((sort) =>
			[false, true].flatMap((descending) =>
				[false, true].map((paged) => ({ descending, paged, sort })),
			),
		),
	)(
		"reads an index for $sort.column.name, descending $descending, after a cursor $paged",
		async ({ descending, paged, sort }) => {
			const keyset = postgresKeysetCreate({
				after: paged ? { id: idCreate("foo"), values: [sort.value] } : null,
				idColumn: foo.id,
				sorts: [{ column: sort.column, descending, kind: sort.kind }],
			});
			const query = db
				.select()
				.from(foo)
				.where(keyset.where)
				.orderBy(...keyset.orderBy)
				.limit(51)
				.toSQL();
			const plan = await planOf(query);

			expect(plan).toContain(`"Index Name":"${sort.index}"`);
			expect(plan).not.toContain('"Node Type":"Sort"');
		},
	);
});
