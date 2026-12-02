import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { integrationDatabasesDrop } from "./integration-databases-drop.ts";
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
// This Project's host ports: the shell's, else a linked worktree's dev instance's (.env.development.local),
// else the defaults in .env.schema (neither loaded through varlock, so a .env.development.local with
// infisical() references cannot stop the run).
const envFileRead = (name: string): Record<string, string | undefined> => {
	const url = new URL(`../../${name}`, import.meta.url);
	return existsSync(url) ? parseEnv(readFileSync(url, "utf8")) : {};
};
const instancePorts = envFileRead(".env.development.local");
const schemaPorts = envFileRead(".env.schema");
const portRead = (item: string): string | undefined =>
	process.env[item] ?? instancePorts[item] ?? schemaPorts[item];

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
			`postgres://baseline:baseline@localhost:${portRead("POSTGRES_HOST_PORT")}/baseline`,
	);
	// piece-start: redis
	const cacheUrl = urlCreate(
		process.env["INTEGRATION_CACHE_URL"],
		() => `redis://localhost:${portRead("REDIS_HOST_PORT")}`,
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
	const runId = randomUUID().replaceAll("-", "").slice(0, 8);
	project.provide("integrationRunId", runId);
	// The tests' databases stay until here (integration-database.ts says why).
	return () => integrationDatabasesDrop(databaseUrl, runId);
}
