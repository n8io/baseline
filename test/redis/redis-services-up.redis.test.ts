import { execFile } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, it } from "vitest";
import { dockerRun } from "../container/docker-run.ts";
import { repoRoot } from "../repo-root.ts";
import { redisImage } from "./redis-image.ts";

const execFileAsync = promisify(execFile);
const project = `baseline-services-up-${process.pid}`;

const containersRead = (...format: string[]): string[] =>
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
// The start is setup, as in redis-root-setup.ts, so the test's own budget holds only what it checks.
beforeAll(async () => {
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
	await execFileAsync(process.execPath, ["scripts/services-up.ts"], {
		cwd: join(repoRoot, "apps/app"),
		env: {
			...process.env,
			CI: "1",
			COMPOSE_FILE: `compose.yaml:${added}`,
			COMPOSE_PROJECT_NAME: project,
		},
	});
});

afterAll(() => {
	const ids = containersRead("--quiet");
	if (ids.length > 0) dockerRun("rm", "--force", "--volumes", ...ids);
	dockerRun("network", "rm", "--force", `${project}_default`);
});

it("in CI, services-up starts a service the Project added, healthy, and none of the Template's", () => {
	expect(
		containersRead(
			"--format",
			'{{.Label "com.docker.compose.service"}} {{.Status}}',
		),
	).toEqual([expect.stringMatching(/^added Up .*\(healthy\)$/)]);
});
