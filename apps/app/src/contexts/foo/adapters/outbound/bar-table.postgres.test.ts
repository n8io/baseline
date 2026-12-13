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
