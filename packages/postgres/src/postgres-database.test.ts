import { describe, expect, expectTypeOf, it } from "vitest";
import { postgresDatabaseCreate, postgresPoolCreate } from "./index.ts";

// No connection is made: a pool dials on first use.
describe("postgresDatabaseCreate", () => {
	it("wraps a pool from postgresPoolCreate", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: "postgres://localhost/db",
		});

		const db = postgresDatabaseCreate(pgPool);

		expect(typeof db.select).toBe("function");
		expect(Reflect.get(db, "$client")).toBe(pgPool);
	});

	// postgresTransactionRun is the only way to open a transaction: Drizzle's own reports success
	// when Postgres rolls its COMMIT back.
	it("has no transaction, in type or at runtime", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: "postgres://localhost/db",
		});

		const db = postgresDatabaseCreate(pgPool);

		expectTypeOf(db).not.toHaveProperty("transaction");
		expect(Reflect.get(db, "transaction")).toBeUndefined();
	});

	it("refuses a client this Package did not create", async () => {
		const pgClient = { query: async () => ({ rowCount: 0, rows: [] }) };

		expect(() => postgresDatabaseCreate(pgClient)).toThrow(
			new TypeError(
				"postgresDatabaseCreate: pgClient must come from postgresPoolCreate or postgresTransactionRun",
			),
		);
	});
});
