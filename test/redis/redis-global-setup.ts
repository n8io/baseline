import type { TestProject } from "vitest/node";
import { containerLogReady } from "../container/container-log-ready.ts";
import { dockerRun } from "../container/docker-run.ts";
import { redisContainerRun } from "./redis-container-run.ts";

declare module "vitest" {
	export interface ProvidedContext {
		redisUrl: string;
	}
}

// A throwaway Redis 8 on a free port for this run, removed afterward.
export default async function redisGlobalSetup(
	project: Pick<TestProject, "provide">,
	lifetimeSeconds = 1200,
): Promise<() => void> {
	const name = `baseline-redis-test-${process.pid}`;
	redisContainerRun(name, lifetimeSeconds);
	const teardown = (): void => {
		dockerRun("rm", "--force", "--volumes", name);
	};
	try {
		const hostPort = dockerRun("port", name, "6379/tcp").split("\n")[0];
		await containerLogReady({
			count: 1,
			marker: "Ready to accept connections tcp",
			name,
		});
		const url = new URL("redis://localhost");
		url.host = hostPort ?? "";
		project.provide("redisUrl", url.href);
	} catch (error) {
		teardown();
		throw error;
	}
	return teardown;
}
