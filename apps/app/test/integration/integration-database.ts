import pg from "pg";
import { inject } from "vitest";
import { integrationDatabaseNameCreate } from "./integration-database-name.ts";
import { integrationTemplateName } from "./integration-template.ts";

const adminQuery = async (text: string): Promise<void> => {
	const pgClient = new pg.Client({
		connectionString: inject("integrationDatabaseUrl"),
	});
	await pgClient.connect();
	try {
		await pgClient.query(text);
	} finally {
		await pgClient.end();
	}
};

// A migrated, empty database copied from the template database (about 8 ms). `drop` and `await using`
// release it, but do not drop it: DROP DATABASE forces a Postgres checkpoint, which took 8 s on a CI
// runner and ran inside the test. The run's global teardown drops every database it made at once
// (integrationDatabasesDrop), so those checkpoints are shared and no test waits for one.
export const integrationDatabaseCreate = async (): Promise<
	AsyncDisposable & { databaseUrl: string; drop: () => Promise<void> }
> => {
	const name = integrationDatabaseNameCreate(inject("integrationRunId"));
	await adminQuery(
		`CREATE DATABASE "${name}" TEMPLATE "${integrationTemplateName}"`,
	);
	const url = new URL(inject("integrationDatabaseUrl"));
	url.pathname = `/${name}`;
	const drop = async (): Promise<void> => {};
	return { databaseUrl: url.toString(), drop, [Symbol.asyncDispose]: drop };
};
