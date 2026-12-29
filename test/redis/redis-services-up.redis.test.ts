import { expect, it } from "vitest";
import { dockerRun } from "../container/docker-run.ts";
import { redisServicesUpProject } from "./redis-services-up-setup.ts";

const containersRead = (...format: string[]): string[] =>
	dockerRun(
		"ps",
		"--all",
		"--filter",
		`label=com.docker.compose.project=${redisServicesUpProject}`,
		...format,
	)
		.split("\n")
		.filter((line) => line !== "");

// redis-services-up-setup.ts adds the service and runs services-up before any test; this checks what came up.
it("in CI, services-up starts a service the Project added, healthy, and none of the Template's", () => {
	expect(
		containersRead(
			"--format",
			'{{.Label "com.docker.compose.service"}} {{.Status}}',
		),
	).toEqual([expect.stringMatching(/^added Up .*\(healthy\)$/)]);
});
