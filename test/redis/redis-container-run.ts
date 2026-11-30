import { execFileSync } from "node:child_process";

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8", stdio: "pipe" }).trim();

// The pinned Redis 8 image. The root test setup pulls it once, so no test waits on a pull.
export const redisImage =
	"redis:8@sha256:56a1737794e36c3ebe8a4544a8ab421af3ab1a6488fb2238aec228c404933fed";

// Starts a throwaway Redis 8 container: `timeout` ends it after `lifetimeSeconds` and `--rm` removes it, even when
// teardown never runs. Returns the container name; readiness is waited on by redisGlobalSetup, not here.
export const redisContainerRun = (
	name: string,
	lifetimeSeconds: number,
): void => {
	docker(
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
