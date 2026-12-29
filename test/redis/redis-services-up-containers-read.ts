import { dockerRun } from "../container/docker-run.ts";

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
