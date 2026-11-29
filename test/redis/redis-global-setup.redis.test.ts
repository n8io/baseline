import { execFileSync, spawn } from "node:child_process";
import { expect, it } from "vitest";
import { redisContainerRun } from "./redis-container-run.ts";

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8" }).trim();

it("the container ends and is removed after its lifetime, even when teardown never runs", async () => {
	const name = `baseline-redis-test-${process.pid}`;
	// Events since a point before the start are replayed, so the subscriber may connect late and still see
	// the removal. Docker announces the removal itself, so the test waits for that event, never for a timer.
	const since = String(Math.floor(Date.now() / 1000) - 1);
	const destroyed = new Promise<void>((resolve) => {
		const events = spawn(
			"docker",
			[
				"events",
				"--since",
				since,
				"--filter",
				`container=${name}`,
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
	redisContainerRun(name, 1200);
	expect(
		JSON.parse(docker("inspect", "--format", "{{json .Config.Cmd}}", name)),
	).toEqual(expect.arrayContaining(["timeout", "1200"]));
	// timeout(1) treats SIGALRM as its lifetime running out: it stops redis, exits, and --rm removes
	// the container. Teardown is never called.
	docker("kill", "--signal", "SIGALRM", name);
	await destroyed;
	expect(docker("ps", "--all", "--quiet", "--filter", `name=^${name}$`)).toBe(
		"",
	);
});
