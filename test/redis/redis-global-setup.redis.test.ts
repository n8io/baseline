import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { redisRootSetupLifetimeName } from "./redis-root-setup.ts";

const execFileAsync = promisify(execFile);
// Async, so the Docker calls wait on the daemon without holding the test worker's event loop.
const docker = async (...args: string[]): Promise<string> =>
	(await execFileAsync("docker", args, { encoding: "utf8" })).stdout.trim();

it("the container ends and is removed after its lifetime, even when teardown never runs", async () => {
	const name = redisRootSetupLifetimeName;
	// The container was started with a lifetime of 1200 s by the root setup. Events since a point before the
	// kill are replayed, so the subscriber may connect late and still see the removal.
	const since = String(Math.floor(Date.now() / 1000) - 1);
	// Keyed by container ID: a destroy event from an earlier run's container with this name would otherwise match.
	const id = await docker("inspect", "--format", "{{.Id}}", name);
	const destroyed = new Promise<void>((resolve) => {
		const events = spawn(
			"docker",
			[
				"events",
				"--since",
				since,
				"--filter",
				`container=${id}`,
				"--filter",
				"event=destroy",
			],
			{ stdio: ["ignore", "pipe", "ignore"] },
		);
		events.stdout.once("data", () => {
			events.kill();
			resolve();
		});
	});
	expect(
		JSON.parse(
			await docker("inspect", "--format", "{{json .Config.Cmd}}", name),
		),
	).toEqual(expect.arrayContaining(["timeout", "1200"]));
	// timeout(1) treats SIGALRM as its lifetime running out: it stops redis, exits, and --rm removes
	// the container. Teardown is never called.
	await docker("kill", "--signal", "SIGALRM", name);
	await destroyed;
	expect(
		await docker("ps", "--all", "--quiet", "--filter", `name=^${name}$`),
	).toBe("");
});
