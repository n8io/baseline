import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The file the child loads, so `pnpm test --changed` runs this when it changes.
import.meta.glob("./integration-parent-watch.ts", { query: "?raw" });

const watch = join(import.meta.dirname, "integration-parent-watch.ts");

const processIsAlive = (pid: number): boolean => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

// A parent that starts a child the way production-server.ts does and prints its pid. The child would run forever.
const parentStart = async () => {
	const parent = spawn(
		process.execPath,
		[
			"--eval",
			`const child = require("node:child_process").spawn(
				process.execPath,
				["--import", ${JSON.stringify(watch)}, "--eval", "console.log('up'); setInterval(() => {}, 1000)"],
				{ stdio: ["pipe", "pipe", "ignore"] },
			);
			child.stdout.once("data", () => console.log(child.pid));`,
		],
		{ stdio: ["ignore", "pipe", "inherit"] },
	);
	const [pid] = await once(parent.stdout, "data");
	return { childPid: Number(String(pid)), parent };
};

describe("integration-parent-watch", () => {
	it("ends a child whose test run was killed, so it does not keep its ports", async () => {
		const { childPid, parent } = await parentStart();
		expect(processIsAlive(childPid)).toBe(true);
		parent.kill("SIGKILL");
		await expect.poll(() => processIsAlive(childPid)).toBe(false);
	});

	it("does not keep a child running that has nothing left to do", async () => {
		const child = spawn(
			process.execPath,
			["--import", watch, "--eval", "console.log('done')"],
			{ stdio: ["pipe", "ignore", "inherit"] },
		);
		const [code] = await once(child, "exit");
		expect(code).toBe(0);
	});
});
