import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect } from "node:net";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The file the child loads, so `pnpm test --changed` runs this when it changes.
import.meta.glob("./integration-parent-watch.ts", { query: "?raw" });

const watch = join(import.meta.dirname, "integration-parent-watch.ts");

const portAnswers = (port: number): Promise<boolean> =>
	new Promise((resolve) => {
		const socket = connect(port, "127.0.0.1");
		socket.once("connect", () => {
			socket.destroy();
			resolve(true);
		});
		socket.once("error", () => resolve(false));
	});

// A parent that starts a child the way production-server.ts does and prints the port the child holds. The child would
// run forever.
const parentStart = async () => {
	const child =
		"const server = require('node:net').createServer().listen(0, '127.0.0.1', () => console.log(server.address().port));";
	const parent = spawn(
		process.execPath,
		[
			"--eval",
			`require("node:child_process").spawn(
				process.execPath,
				${JSON.stringify(["--import", watch, "--eval", child])},
				{ stdio: ["pipe", "pipe", "ignore"] },
			).stdout.pipe(process.stdout);`,
		],
		{ stdio: ["ignore", "pipe", "inherit"] },
	);
	const [port] = await once(parent.stdout, "data");
	return { parent, port: Number(String(port)) };
};

describe("integration-parent-watch", () => {
	it("ends a child whose test run was killed, so it does not keep its ports", async () => {
		const { parent, port } = await parentStart();
		expect(await portAnswers(port)).toBe(true);
		parent.kill("SIGKILL");
		await expect.poll(() => portAnswers(port)).toBe(false);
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
