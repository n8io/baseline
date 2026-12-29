import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";
import { dockerRun } from "../container/docker-run.ts";
import { repoRoot } from "../repo-root.ts";
import { redisImage } from "./redis-image.ts";

declare module "vitest" {
	interface ProvidedContext {
		redisServicesUpProject: string;
	}
}

/** The lines `docker ps --all` prints for a Compose project's containers, in `format`. */
export const redisServicesUpContainersRead = (
	project: string,
	...format: string[]
): string[] =>
	dockerRun(
		"ps",
		"--all",
		"--filter",
		`label=com.docker.compose.project=${project}`,
		...format,
	)
		.split("\n")
		.filter((line) => line !== "");

// The Template has no service with the `integration` profile, so its own CI never starts one. This adds one the way a
// Project does, with the Redis image the root setup has already pulled, and runs the script as CI's integration job does.
// Started here, before any test, so the start is not inside a hook's budget; the test only checks what came up.
// Its project name has this run's pid, so two root runs on one machine never remove each other's containers; the
// test, in a worker, gets the name from `provide`.
export default function redisServicesUpSetup(project: TestProject): () => void {
	const name = `baseline-services-up-${process.pid}`;
	project.provide("redisServicesUpProject", name);
	const teardown = (): void => {
		const ids = redisServicesUpContainersRead(name, "--quiet");
		if (ids.length > 0) dockerRun("rm", "--force", "--volumes", ...ids);
		dockerRun("network", "rm", "--force", `${name}_default`);
	};
	teardown();
	using folder = mkdtempDisposableSync(join(tmpdir(), "services-up-"));
	const added = join(folder.path, "compose.added.yaml");
	// Without start_interval, Docker's first health check waits a whole interval.
	writeFileSync(
		added,
		`services:
  added:
    image: ${redisImage}
    profiles: [integration]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      start_interval: 100ms
      start_period: 15s
`,
	);
	execFileSync(process.execPath, ["scripts/services-up.ts"], {
		cwd: join(repoRoot, "apps/app"),
		env: {
			...process.env,
			CI: "1",
			COMPOSE_FILE: `compose.yaml:${added}`,
			COMPOSE_PROJECT_NAME: name,
		},
		stdio: "pipe",
	});
	return teardown;
}
