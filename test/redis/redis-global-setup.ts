import type { TestProject } from "vitest/node";
import { containerGlobalSetup } from "../container/container-global-setup.ts";
import { redisContainerRun } from "./redis-container-run.ts";

declare module "vitest" {
	export interface ProvidedContext {
		redisUrl: string;
	}
}

// A throwaway Redis 8 on a free port for this run, removed afterward.
export default function redisGlobalSetup(
	project: Pick<TestProject, "provide">,
	lifetimeSeconds = 1200,
): Promise<() => void> {
	const name = `baseline-redis-test-${process.pid}`;
	return containerGlobalSetup({
		containerPort: 6379,
		count: 1,
		marker: "Ready to accept connections tcp",
		name,
		provide: (hostPort) => {
			const url = new URL("redis://localhost");
			url.host = hostPort;
			project.provide("redisUrl", url.href);
		},
		start: () => redisContainerRun(name, lifetimeSeconds),
	});
}
