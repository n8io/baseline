import { execFileSync, spawn } from "node:child_process";
import type { TestProject } from "vitest/node";
// Loads the ProvidedContext keys this file provides.
import type {} from "./postgres-test-database.ts";

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8", stdio: "pipe" }).trim();

// The image starts a temporary init server (socket only) that logs this line, stops it, then starts the real server that logs it again. Waiting for the second one is the event the real server is up; no polling.
const ready = ({
	count,
	marker,
	name,
}: {
	count: number;
	marker: string;
	name: string;
}): Promise<void> =>
	new Promise((resolve, reject) => {
		const logs = spawn("docker", ["logs", "--follow", name], {
			stdio: ["ignore", "pipe", "pipe"],
		});
		let text = "";
		let settled = false;
		const onData = (chunk: Buffer): void => {
			text += chunk.toString();
			if (!settled && text.split(marker).length - 1 >= count) {
				settled = true;
				logs.kill();
				resolve();
			}
		};
		logs.stdout.on("data", onData);
		logs.stderr.on("data", onData);
		logs.on("error", reject);
		logs.on("close", () => {
			if (!settled) {
				settled = true;
				reject(new Error(`${name} stopped before it was ready:\n${text}`));
			}
		});
	});

// A throwaway Postgres 18 on a free port for this run, removed afterward. Any package's vitest config can list it.
// `timeout` ends the container after `lifetimeSeconds` and `--rm` removes it, even when teardown never runs.
export default async function postgresGlobalSetup(
	project: Pick<TestProject, "provide">,
	lifetimeSeconds = 1200,
): Promise<() => void> {
	const name = `baseline-postgres-test-${process.pid}`;
	docker(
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
		docker("rm", "--force", "--volumes", name);
	};
	try {
		const hostPort = docker("port", name, "5432/tcp").split("\n")[0];
		await ready({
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
