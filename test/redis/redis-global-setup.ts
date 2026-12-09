import { execFileSync, spawn } from "node:child_process";
import type { TestProject } from "vitest/node";
import { redisContainerRun } from "./redis-container-run.ts";

declare module "vitest" {
	export interface ProvidedContext {
		redisUrl: string;
	}
}

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8", stdio: "pipe" }).trim();

// Redis logs this line once it accepts TCP connections. Following the log is an event wait, not a poll.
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

// A throwaway Redis 8 on a free port for this run, removed afterward.
export default async function redisGlobalSetup(
	project: Pick<TestProject, "provide">,
	lifetimeSeconds = 1200,
): Promise<() => void> {
	const name = `baseline-redis-test-${process.pid}`;
	redisContainerRun(name, lifetimeSeconds);
	const teardown = (): void => {
		docker("rm", "--force", "--volumes", name);
	};
	try {
		const hostPort = docker("port", name, "6379/tcp").split("\n")[0];
		await ready({ count: 1, marker: "Ready to accept connections tcp", name });
		const url = new URL("redis://localhost");
		url.host = hostPort ?? "";
		project.provide("redisUrl", url.href);
	} catch (error) {
		teardown();
		throw error;
	}
	return teardown;
}
