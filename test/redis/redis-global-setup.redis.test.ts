import { execFileSync, spawn } from "node:child_process";
import { expect, it } from "vitest";
import { redisRootSetupLifetimeName } from "./redis-root-setup.ts";

const docker = (...args: string[]): string =>
	execFileSync("docker", args, { encoding: "utf8" }).trim();

// Docker's removal event can land well past the 5 s default on a busy runner, so the wait gets this budget.
const removalBudgetMs = 30_000;

it(
	"the container ends and is removed after its lifetime, even when teardown never runs",
	async () => {
		const name = redisRootSetupLifetimeName;
		// The container was started with a lifetime of 1200 s by the root setup. Events since a point before the
		// kill are replayed, so the subscriber may connect late and still see the removal.
		const since = String(Math.floor(Date.now() / 1000) - 1);
		// Keyed by container ID: a destroy event from an earlier run's container with this name would otherwise match.
		const id = docker("inspect", "--format", "{{.Id}}", name);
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
			JSON.parse(docker("inspect", "--format", "{{json .Config.Cmd}}", name)),
		).toEqual(expect.arrayContaining(["timeout", "1200"]));
		// timeout(1) treats SIGALRM as its lifetime running out: it stops redis, exits, and --rm removes
		// the container. Teardown is never called.
		docker("kill", "--signal", "SIGALRM", name);
		await destroyed;
		expect(docker("ps", "--all", "--quiet", "--filter", `name=^${name}$`)).toBe(
			"",
		);
	},
	removalBudgetMs,
);
