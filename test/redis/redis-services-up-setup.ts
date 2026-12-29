import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dockerRun } from "../container/docker-run.ts";
import { repoRoot } from "../repo-root.ts";
import { redisImage } from "./redis-image.ts";

// The Compose project the services-up test reads. A name of its own, not a pid: this runs in the main process and
// the test in a worker.
export const redisServicesUpProject = "baseline-services-up-test";

/** The lines `docker ps --all` prints for the project's containers, in `format`. */
export const redisServicesUpContainersRead = (...format: string[]): string[] =>
	dockerRun(
		"ps",
		"--all",
		"--filter",
		`label=com.docker.compose.project=${redisServicesUpProject}`,
		...format,
	)
		.split("\n")
		.filter((line) => line !== "");

// The Template has no service with the `integration` profile, so its own CI never starts one. This adds one the way a
// Project does, with the Redis image the root setup has already pulled, and runs the script as CI's integration job does.
// Started here, before any test, so the start is not inside a hook's budget; the test only checks what came up.
export default function redisServicesUpSetup(): () => void {
	const teardown = (): void => {
		const ids = redisServicesUpContainersRead("--quiet");
		if (ids.length > 0) dockerRun("rm", "--force", "--volumes", ...ids);
		dockerRun("network", "rm", "--force", `${redisServicesUpProject}_default`);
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
			COMPOSE_PROJECT_NAME: redisServicesUpProject,
		},
		stdio: "pipe",
	});
	return teardown;
}
