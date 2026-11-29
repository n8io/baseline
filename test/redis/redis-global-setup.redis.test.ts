import { execFileSync, spawn } from "node:child_process";
import { expect, it } from "vitest";
import globalSetup from "./redis-global-setup.ts";

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8" }).trim();

it("the container ends and is removed after its lifetime, even when teardown never runs", async () => {
	const name = `baseline-redis-test-${process.pid}`;
	// Docker announces the removal itself, so the test waits for that event, never for a timer.
	const destroyed = new Promise<void>((resolve) => {
		const events = spawn(
			"docker",
			["events", "--filter", `container=${name}`, "--filter", "event=destroy"],
			{ stdio: ["ignore", "pipe", "ignore"] },
		);
		events.stdout.once("data", () => {
			events.kill();
			resolve();
		});
	});
	await globalSetup({ provide: () => undefined }, 1200);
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
