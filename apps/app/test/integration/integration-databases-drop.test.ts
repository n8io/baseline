import pg from "pg";
import { expect, inject, it, onTestFinished } from "vitest";
import { integrationDatabaseCreate } from "./integration-database.ts";
import {
	integrationDatabaseNameCreate,
	integrationDatabaseNameRunIdCreate,
} from "./integration-database-name.ts";
import {
	integrationDatabasesDrop,
	integrationDatabasesDropReleased,
} from "./integration-databases-drop.ts";

// A run of its own, so no other test's databases are counted or dropped.
const runCreate = async () => {
	const databaseUrl = inject("integrationDatabaseUrl");
	const runId = integrationDatabaseNameRunIdCreate();
	const pgClient = new pg.Client({ connectionString: databaseUrl });
	await pgClient.connect();
	onTestFinished(async () => {
		await pgClient.end();
		await integrationDatabasesDrop(databaseUrl, runId);
	});
	return {
		databaseCreate: async ({ released }: { released: boolean }) => {
			const name = integrationDatabaseNameCreate(runId);
			await pgClient.query(
				`CREATE DATABASE "${name}" ALLOW_CONNECTIONS ${!released}`,
			);
			return name;
		},
		databaseUrl,
		names: async () =>
			(
				await pgClient.query<{ datname: string }>(
					"SELECT datname FROM pg_database WHERE starts_with(datname, $1)",
					[`test_${runId}_`],
				)
			).rows.map(({ datname }) => datname),
		runId,
	};
};

it("drops the databases tests are done with while the run goes on", async () => {
	const run = await runCreate();
	const used = await run.databaseCreate({ released: false });
	await run.databaseCreate({ released: true });
	await run.databaseCreate({ released: true });

	await integrationDatabasesDropReleased({ ...run, atLeast: 2 });

	expect(await run.names()).toEqual([used]);
});

it("waits until enough are done, so they share Postgres's checkpoints", async () => {
	const run = await runCreate();
	const released = await run.databaseCreate({ released: true });

	await integrationDatabasesDropReleased({ ...run, atLeast: 2 });

	expect(await run.names()).toEqual([released]);
});

it("counts a database as done once its test releases it", async () => {
	const { databaseUrl, drop } = await integrationDatabaseCreate();
	const connect = async () => {
		const pgClient = new pg.Client({ connectionString: databaseUrl });
		await pgClient.connect();
		await pgClient.end();
	};
	await connect();

	await drop();

	await expect(connect()).rejects.toThrow(
		/not currently accepting connections|does not exist/,
	);
});
