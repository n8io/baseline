import { describe, expect, it } from "vitest";
import { ciWatchArgsRead } from "../scripts/ci-watch.ts";
import { kickoffArgsRead } from "../scripts/kickoff.ts";
import { prPreArgsRead } from "../scripts/pr-pre-args-read.ts";
import { releaseVerifyArgsRead } from "../scripts/release-verify.ts";
import { argsReadCapture } from "./args-read-capture.ts";

// Every root script reads its command line with argsParse, so each answers --help with its usage
// and an argument it does not know with the error, the usage and exit code 1. Each script's main
// runs its args reader first and stops when it returns undefined, so these run the reader in this
// process: a cold Node process per case only added its boot, seconds on a busy CI runner.
const scripts = [
	{ command: "ci:watch", read: ciWatchArgsRead },
	{ command: "kickoff", read: kickoffArgsRead },
	{ command: "pre-pr", read: prPreArgsRead },
	{ command: "release:verify", read: releaseVerifyArgsRead },
];

describe("root scripts' command line", () => {
	it.each(scripts)(
		"$command prints its usage for --help",
		({ command, read }) => {
			const run = argsReadCapture(() => read(["--help"]));

			expect(run.parsed).toBeUndefined();
			expect(run.status).toBe(0);
			expect(run.stdout).toContain(`Usage: pnpm ${command}`);
			expect(run.stderr).toBe("");
		},
	);

	it.each(scripts)(
		"$command refuses a flag it does not know",
		({ command, read }) => {
			const run = argsReadCapture(() => read(["--nope"]));

			expect(run.parsed).toBeUndefined();
			expect(run.status).toBe(1);
			expect(run.stderr).toContain(`${command}: `);
			expect(run.stderr).toContain("--nope");
			expect(run.stderr).toContain(`Usage: pnpm ${command}`);
		},
	);

	it("kickoff prints its usage with exit code 1 when the title is missing", () => {
		const run = argsReadCapture(() => kickoffArgsRead(["7"]));

		expect(run.parsed).toBeUndefined();
		expect(run.status).toBe(1);
		expect(run.stderr).toContain("Usage: pnpm kickoff");
	});

	it("ci:watch prints its usage with exit code 1 when the pull request number is missing", () => {
		const run = argsReadCapture(() => ciWatchArgsRead([]));

		expect(run.parsed).toBeUndefined();
		expect(run.status).toBe(1);
		expect(run.stderr).toContain("Usage: pnpm ci:watch");
	});
});
