import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, inject, onTestFinished } from "vitest";

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8", stdio: "pipe" }).trim();

const isAnswering = async (url: URL): Promise<boolean> => {
	const pgClient = new pg.Client({ connectionString: url.toString() });
	try {
		await pgClient.connect();
		await pgClient.query("SELECT 1");
		return true;
	} catch {
		return false;
	} finally {
		await pgClient.end();
	}
};

/** PgBouncer in front of the test database, removed when the test ends. Returns its URL. */
export const postgresTestPgbouncerStart = async (
	databaseUrl: string,
	poolMode: "session" | "transaction",
): Promise<string> => {
	const name = `baseline-pgbouncer-test-${randomUUID()}`;
	const upstream = new URL(databaseUrl);
	upstream.host = `${docker(
		"inspect",
		"--format",
		"{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
		inject("postgresContainer"),
	)}:5432`;
	docker(
		"run",
		"--detach",
		"--rm",
		"--name",
		name,
		"--env",
		`DATABASE_URL=${upstream}`,
		"--env",
		`POOL_MODE=${poolMode}`,
		"--env",
		"AUTH_TYPE=scram-sha-256",
		"--env",
		// What every pool sends when it connects, and PgBouncer refuses unless told.
		"IGNORE_STARTUP_PARAMETERS=statement_timeout,idle_in_transaction_session_timeout",
		"--publish",
		"127.0.0.1::5432",
		// Like the Postgres container, it ends by itself when teardown never runs.
		"--entrypoint",
		"timeout",
		"edoburu/pgbouncer:v1.26.1-p0",
		"300",
		"/entrypoint.sh",
		"/usr/bin/pgbouncer",
		"/etc/pgbouncer/pgbouncer.ini",
	);
	onTestFinished(() => {
		docker("rm", "--force", "--volumes", name);
	});
	const url = new URL(databaseUrl);
	url.host = docker("port", name, "5432/tcp").split("\n")[0] ?? "";
	await expect
		.poll(() => isAnswering(url), { interval: 20, timeout: 5_000 })
		.toBe(true);
	return url.toString();
};
