import type { TestProject } from "vitest/node";
import { containerLogReady } from "../container/container-log-ready.ts";
import { dockerRun } from "../container/docker-run.ts";
// Loads the ProvidedContext keys this file provides.
import type {} from "./postgres-test-database.ts";

// A throwaway Postgres 18 on a free port for this run, removed afterward. Any package's vitest config can list it.
// `timeout` ends the container after `lifetimeSeconds` and `--rm` removes it, even when teardown never runs.
export default async function postgresGlobalSetup(
	project: Pick<TestProject, "provide">,
	lifetimeSeconds = 1200,
): Promise<() => void> {
	const name = `baseline-postgres-test-${process.pid}`;
	dockerRun(
		"run",
		"--detach",
		"--rm",
		"--name",
		name,
		"--env",
		"POSTGRES_PASSWORD=postgres",
		"--publish",
		"127.0.0.1::5432",
		// The data lives in memory: the container is thrown away, so nothing needs to reach a disk.
		"--tmpfs",
		"/var/lib/postgresql",
		"postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328",
		"timeout",
		String(lifetimeSeconds),
		"docker-entrypoint.sh",
		"postgres",
		// No durability for a throwaway database: without these, each commit waits on a WAL flush,
		// and on a CI runner's disk that wait dominates the queue's many small transactions.
		"-c",
		"fsync=off",
		"-c",
		"synchronous_commit=off",
		"-c",
		"full_page_writes=off",
	);
	const teardown = (): void => {
		dockerRun("rm", "--force", "--volumes", name);
	};
	try {
		const hostPort = dockerRun("port", name, "5432/tcp").split("\n")[0];
		// The image starts a temporary init server (socket only) that logs this line, stops it, then starts the real server that logs it again: waiting for the second one is the event the real server is up.
		await containerLogReady({
			count: 2,
			marker: "database system is ready to accept connections",
			name,
		});
		const adminUrl = new URL("postgres://postgres:postgres@localhost/postgres");
		adminUrl.host = hostPort ?? "";
		project.provide("postgresAdminUrl", adminUrl.href);
		project.provide("postgresContainer", name);
	} catch (error) {
		teardown();
		throw error;
	}
	return teardown;
}
