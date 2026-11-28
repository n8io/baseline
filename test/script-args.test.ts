import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Every root script reads its command line with argsParse, so each answers --help with its usage
// and an argument it does not know with the error, the usage and exit code 1. These runs stop
// before the script reads git, the network or a token.
const scripts = [
	{ command: "ci:watch", file: "ci-watch.ts" },
	{ command: "kickoff", file: "kickoff.ts" },
	{ command: "pre-pr", file: "pre-pr.ts" },
	{ command: "release:verify", file: "release-verify.ts" },
];

const run = (file: string, args: string[]) =>
	spawnSync(
		process.execPath,
		[fileURLToPath(new URL(`../scripts/${file}`, import.meta.url)), ...args],
		{ encoding: "utf8" },
	);

// Each case starts a cold Node process, which can take seconds on a busy CI runner where every
// Package's tests run at once; the default 5 s budget is for in-process tests.
const spawnTimeoutMs = 30_000;

describe("root scripts' command line", { timeout: spawnTimeoutMs }, () => {
	it.each(scripts)(
		"$command prints its usage for --help",
		({ command, file }) => {
			const child = run(file, ["--help"]);

			expect(child.status).toBe(0);
			expect(child.stdout).toContain(`Usage: pnpm ${command}`);
			expect(child.stderr).toBe("");
		},
	);

	it.each(scripts)(
		"$command refuses a flag it does not know",
		({ command, file }) => {
			const child = run(file, ["--nope"]);

			expect(child.status).toBe(1);
			expect(child.stderr).toContain(`${command}: `);
			expect(child.stderr).toContain("--nope");
			expect(child.stderr).toContain(`Usage: pnpm ${command}`);
		},
	);

	it("kickoff prints its usage with exit code 1 when the title is missing", () => {
		const child = run("kickoff.ts", ["7"]);

		expect(child.status).toBe(1);
		expect(child.stderr).toContain("Usage: pnpm kickoff");
	});
});
