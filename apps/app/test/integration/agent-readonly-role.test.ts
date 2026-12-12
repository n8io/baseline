import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "./integration-database.ts";

const roleSql = readFileSync(
	new URL("../../deploy/postgres/agent-readonly.sql", import.meta.url),
	"utf8",
);
const { databaseUrl } = await integrationDatabaseCreate();

const admin = new pg.Client({ connectionString: databaseUrl });
await admin.connect();
// compose runs the file at first start; this database was copied from a template, so run it here.
await admin.query(roleSql);

const readOnlyUrl = new URL(databaseUrl);
readOnlyUrl.username = "agent_readonly";
readOnlyUrl.password = "agent_readonly";
const reader = new pg.Client({ connectionString: readOnlyUrl.toString() });
await reader.connect();

afterAll(async () => {
	await reader.end();
	await admin.end();
});

describe("agent_readonly role", () => {
	it("reads the tables the migrations made", async () => {
		const { rows } = await reader.query(
			"SELECT count(*)::int AS n FROM foo.foo",
		);
		expect(rows[0]?.n).toBe(0);
	});

	it.each([
		[
			"insert",
			`INSERT INTO foo.foo (id, name) VALUES (gen_random_uuid(), 'x')`,
		],
		["update", "UPDATE foo.foo SET name = 'x'"],
		["delete", "DELETE FROM foo.foo"],
		["create table", "CREATE TABLE foo.nope (id int)"],
		["drop table", "DROP TABLE foo.foo"],
		["truncate", "TRUNCATE foo.foo"],
	])("cannot %s", async (_name, statement) => {
		await expect(reader.query(statement)).rejects.toThrow(
			/permission denied|read-only transaction/,
		);
	});

	it("stays read-only when the session asks for a write transaction", async () => {
		await reader.query("SET default_transaction_read_only = off");
		await expect(reader.query("DELETE FROM foo.foo")).rejects.toThrow(
			/permission denied/,
		);
	});
});
