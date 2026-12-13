import { dockerRun } from "../container/docker-run.ts";
import { redisImage } from "./redis-image.ts";

// Starts a throwaway Redis 8 container: `timeout` ends it after `lifetimeSeconds` and `--rm` removes it, even when
// teardown never runs. Returns the container name; readiness is waited on by redisGlobalSetup, not here.
export const redisContainerRun = (
	name: string,
	lifetimeSeconds: number,
): void => {
	dockerRun(
		"run",
		"--detach",
		"--rm",
		"--name",
		name,
		"--publish",
		"127.0.0.1::6379",
		redisImage,
		"timeout",
		String(lifetimeSeconds),
		"docker-entrypoint.sh",
		"redis-server",
		// No RDB snapshot: a test Redis holds nothing worth saving, and the save on shutdown is what made the
		// container slow to exit when its lifetime ended.
		"--save",
		"",
	);
};
