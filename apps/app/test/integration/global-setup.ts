import { execFileSync } from "node:child_process";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { integrationDatabaseNameRunIdCreate } from "./integration-database-name.ts";
import { integrationDatabasesDrop } from "./integration-databases-drop.ts";
import { integrationDatabasesSweepStart } from "./integration-databases-sweep.ts";
import { integrationPortsRead } from "./integration-ports.ts";
import {
	integrationTemplateCreate,
	integrationTemplateName,
} from "./integration-template.ts";

declare module "vitest" {
	export interface ProvidedContext {
		// piece-start: redis
		integrationCacheUrl: string;
		// piece-end: redis
		integrationDatabaseUrl: string;
		integrationRunId: string;
	}
}

// Only INTEGRATION_* URLs count, so a DATABASE_URL set for something else is never dropped into. Without
// them, the compose.yaml services on this Project's host ports (CI's service containers use the defaults).
// This Project's host ports (integration-ports.ts).
const urlCreate = (
	value: string | undefined,
	fallback: () => string,
): string => (value !== undefined && value !== "" ? value : fallback());

// Runs src/migrate.ts once against a fresh template database (integration-template.ts); each test
// file copies it (integrationDatabaseCreate). One Postgres and one Redis per run. Its teardown drops
// the copies the run made.
export default async function integrationGlobalSetup(
	project: TestProject,
): Promise<() => Promise<void>> {
	const databaseUrl = urlCreate(
		process.env["INTEGRATION_DATABASE_URL"],
		() =>
			Object.assign(
				new URL("postgres://baseline:baseline@localhost/baseline"),
				{
					port: String(integrationPortsRead("POSTGRES_HOST_PORT")),
				},
			).href,
	);
	// piece-start: redis
	const cacheUrl = urlCreate(
		process.env["INTEGRATION_CACHE_URL"],
		() =>
			Object.assign(new URL("redis://localhost"), {
				port: String(integrationPortsRead("REDIS_HOST_PORT")),
			}).href,
	);
	project.provide("integrationCacheUrl", cacheUrl);
	// piece-end: redis
	const pgClient = new pg.Client({ connectionString: databaseUrl });
	await pgClient.connect();
	try {
		await integrationTemplateCreate(pgClient);
	} finally {
		await pgClient.end();
	}
	const templateUrl = new URL(databaseUrl);
	templateUrl.pathname = `/${integrationTemplateName}`;
	execFileSync("node", ["--import", "varlock/auto-load", "src/migrate.ts"], {
		env: {
			...process.env,
			APP_ENV: "test",
			DATABASE_URL: templateUrl.toString(),
		},
		stdio: "inherit",
	});
	project.provide("integrationDatabaseUrl", databaseUrl);
	const runId = integrationDatabaseNameRunIdCreate();
	project.provide("integrationRunId", runId);
	// Drops finished databases as the run goes (integration-database.ts says why not in the test), the rest here.
	const sweep = integrationDatabasesSweepStart({ databaseUrl, runId });
	return async () => {
		await sweep.stop();
		await integrationDatabasesDrop(databaseUrl, runId);
	};
}
