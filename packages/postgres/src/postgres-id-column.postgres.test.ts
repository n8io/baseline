import { type Id, idCreate, idToUuid } from "@n8io/baseline-id";
import { eq } from "drizzle-orm";
import { pgTable, text } from "drizzle-orm/pg-core";
import {
	afterAll,
	beforeAll,
	describe,
	expect,
	expectTypeOf,
	it,
} from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	postgresDatabaseCreate,
	postgresIdColumnCreate,
	postgresPoolCreate,
} from "./index.ts";

const fooTable = pgTable("foo", {
	id: postgresIdColumnCreate("foo")().primaryKey(),
	name: text().notNull(),
});

let pgPool: ReturnType<typeof postgresPoolCreate>;

beforeAll(async () => {
	pgPool = postgresPoolCreate({
		databaseUrl: await postgresTestDatabaseCreate(),
	});
	await pgPool.query(
		"CREATE TABLE foo (id uuid PRIMARY KEY, name text NOT NULL)",
	);
});

afterAll(async () => {
	await pgPool.end();
});

describe("postgresIdColumnCreate", () => {
	it("stores a uuid and reads back the prefixed id", async () => {
		const db = postgresDatabaseCreate(pgPool);
		const id = idCreate("foo");
		await db.insert(fooTable).values({ id, name: "one" });

		const [row] = await db.select().from(fooTable).where(eq(fooTable.id, id));
		const raw = await pgPool.query<{ id: string; type: string }>(
			"SELECT id::text AS id, pg_typeof(id)::text AS type FROM foo",
		);

		expectTypeOf(row?.id).toEqualTypeOf<Id<"foo"> | undefined>();
		expect(row).toEqual({ id, name: "one" });
		expect(raw.rows).toEqual([{ id: idToUuid(id), type: "uuid" }]);
	});

	it("refuses an id with another prefix cast past the types", async () => {
		const db = postgresDatabaseCreate(pgPool);
		const insert = db.insert(fooTable);

		await expect(async () => {
			// The `bar` id is one the types refuse; apply it past them.
			await Reflect.apply(Reflect.get(insert, "values"), insert, [
				{ id: idCreate("bar"), name: "two" },
			]);
		}).rejects.toThrow(
			new TypeError("postgresIdColumnCreate: value must be a foo id"),
		);
	});
});
