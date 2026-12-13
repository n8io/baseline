import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	postgresDatabaseCreate,
	postgresErrorIsUniqueViolation,
	postgresPoolCreate,
} from "./index.ts";

describe("postgresErrorIsUniqueViolation", () => {
	it("finds the pg error inside Drizzle's DrizzleQueryError", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: await postgresTestDatabaseCreate(),
		});
		const db = postgresDatabaseCreate(pgPool);
		await db.execute(
			sql`CREATE TABLE foo (name text CONSTRAINT foo_name_key UNIQUE)`,
		);
		await db.execute(sql`INSERT INTO foo (name) VALUES ('one')`);

		const error = await db
			.execute(sql`INSERT INTO foo (name) VALUES ('one')`)
			.catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(Error);
		expect(error instanceof Error ? error.constructor.name : undefined).toBe(
			"DrizzleQueryError",
		);
		expect(postgresErrorIsUniqueViolation(error, "foo_name_key")).toBe(true);
		expect(postgresErrorIsUniqueViolation(error, "foo_pkey")).toBe(false);
	});
});
