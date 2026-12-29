import { expect, inject, it } from "vitest";
import { redisServicesUpContainersRead } from "./redis-services-up-containers-read.ts";

// redis-services-up-setup.ts adds the service and runs services-up before any test; this checks what came up.
it("in CI, services-up starts a service the Project added, healthy, and none of the Template's", () => {
	expect(
		redisServicesUpContainersRead(
			inject("redisServicesUpProject"),
			"--format",
			'{{.Label "com.docker.compose.service"}} {{.Status}}',
		),
	).toEqual([expect.stringMatching(/^added Up .*\(healthy\)$/)]);
});
