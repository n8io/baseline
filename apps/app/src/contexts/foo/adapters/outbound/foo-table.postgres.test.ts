import { idCreate } from "@n8io/baseline-id";
import {
	postgresDatabaseCreate,
	postgresKeysetCreate,
	postgresPoolCreate,
} from "@n8io/baseline-postgres";
import { afterAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "../../../../../test/integration/integration-database.ts";
import { foo } from "./foo-table.ts";
import { fooTableTestPlan } from "./foo-table-test-plan.ts";

const { databaseUrl, drop } = await integrationDatabaseCreate();
const pgPool = postgresPoolCreate({ databaseUrl, max: 2 });
const db = postgresDatabaseCreate(pgPool);

afterAll(async () => {
	await pgPool.end();
	await drop();
});

const planOf = (statement: { params: unknown[]; sql: string }) =>
	fooTableTestPlan(pgPool, statement);

const sorts = [
	// model-create-start: name
	{ column: foo.name, index: "foo_name_c_id_idx", kind: "text", value: "m" },
	// model-create-end: name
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
