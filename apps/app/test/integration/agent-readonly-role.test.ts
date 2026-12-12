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
// A table of its own: a Project may have removed the Template's foo context.
await admin.query(
	"CREATE TABLE public.agent_readonly_probe (id int, name text)",
);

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
	it("reads a table", async () => {
		const { rows } = await reader.query(
			"SELECT count(*)::int AS n FROM public.agent_readonly_probe",
		);
		expect(rows[0]?.n).toBe(0);
	});

	it.each([
		[
			"insert",
			`INSERT INTO public.agent_readonly_probe (id, name) VALUES (1, 'x')`,
		],
		["update", "UPDATE public.agent_readonly_probe SET name = 'x'"],
		["delete", "DELETE FROM public.agent_readonly_probe"],
		["create table", "CREATE TABLE public.nope (id int)"],
		["drop table", "DROP TABLE public.agent_readonly_probe"],
		["truncate", "TRUNCATE public.agent_readonly_probe"],
	])("cannot %s", async (_name, statement) => {
		await expect(reader.query(statement)).rejects.toThrow(
			/permission denied|read-only transaction/,
		);
	});

	it("stays read-only when the session asks for a write transaction", async () => {
		await reader.query("SET default_transaction_read_only = off");
		await expect(
			reader.query("DELETE FROM public.agent_readonly_probe"),
		).rejects.toThrow(/permission denied/);
	});
});
