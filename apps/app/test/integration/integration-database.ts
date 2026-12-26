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
// release it: it takes no new connection from then on, but is not dropped yet. DROP DATABASE forces a
// Postgres checkpoint, which took 8 s on a CI runner and ran inside the test, so the run drops the
// released ones in batches, outside any test (integration-databases-sweep.ts), and the rest at its end.
export const integrationDatabaseCreate = async (): Promise<
	AsyncDisposable & { databaseUrl: string; drop: () => Promise<void> }
> => {
	const name = integrationDatabaseNameCreate(inject("integrationRunId"));
	await adminQuery(
		`CREATE DATABASE "${name}" TEMPLATE "${integrationTemplateName}"`,
	);
	const url = new URL(inject("integrationDatabaseUrl"));
	url.pathname = `/${name}`;
	const drop = (): Promise<void> =>
		adminQuery(`ALTER DATABASE "${name}" ALLOW_CONNECTIONS false`);
	return { databaseUrl: url.toString(), drop, [Symbol.asyncDispose]: drop };
};
