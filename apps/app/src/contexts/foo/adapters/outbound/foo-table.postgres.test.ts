import { idCreate } from "@n8io/baseline-id";
import {
	postgresDatabaseCreate,
	postgresKeysetCreate,
	postgresPoolCreate,
} from "@n8io/baseline-postgres";
import { and, eq, isNull, lt } from "drizzle-orm";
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

describe("foo table owner index", () => {
	it.each([false, true])(
		"reads one owner's unarchived foos newest first from one index, after a cursor %s",
		async (paged) => {
			const keyset = postgresKeysetCreate({
				after: paged
					? { id: idCreate("foo"), values: ["2026-11-03T00:00:00.000Z"] }
					: null,
				idColumn: foo.id,
				sorts: [{ column: foo.createdAt, descending: true, kind: "date" }],
			});
			const query = db
				.select()
				.from(foo)
				.where(
					and(isNull(foo.archivedAt), eq(foo.createdBy, "user"), keyset.where),
				)
				.orderBy(...keyset.orderBy)
				.limit(51)
				.toSQL();
			const plan = await planOf(query);

			expect(plan).toContain('"Index Name":"foo_created_by_created_at_id_idx"');
			expect(plan).not.toContain('"Node Type":"Sort"');
		},
	);
});

describe("foo table stale index", () => {
	it("finds stale foos in an index that leaves the archived ones out", async () => {
		const query = db
			.select({ id: foo.id })
			.from(foo)
			.where(
				and(isNull(foo.archivedAt), lt(foo.updatedAt, new Date("2027-01-01"))),
			)
			.limit(50)
			.toSQL();

		expect(await planOf(query)).toContain(
			'"Index Name":"foo_updated_at_unarchived_idx"',
		);
	});
});
