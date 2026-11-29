import { execFileSync, spawn } from "node:child_process";
import { expect, it } from "vitest";
import globalSetup from "./postgres-global-setup.ts";

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8" }).trim();

it("the container ends and is removed after its lifetime, even when teardown never runs", async () => {
	const name = `baseline-postgres-test-${process.pid}`;
	// Docker announces the removal itself, so the test waits for that event instead of sleeping.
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
	await globalSetup({ provide: () => undefined }, 6);
	expect(
		JSON.parse(docker("inspect", "--format", "{{json .Config.Cmd}}", name)),
	).toEqual(expect.arrayContaining(["timeout", "6"]));
	await destroyed;
	expect(docker("ps", "--all", "--quiet", "--filter", `name=^${name}$`)).toBe(
		"",
	);
}, 20_000);
