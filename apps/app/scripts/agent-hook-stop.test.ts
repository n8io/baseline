import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentHookStop } from "./agent-hook-stop.ts";

const gitRepoMake = (): string => {
	const dir = mkdtempSync(join(tmpdir(), "agent-hook-stop-"));
	const git = (...args: string[]) =>
		execFileSync(
			"git",
			["-c", "user.name=t", "-c", "user.email=t@t", ...args],
			{
				cwd: dir,
				stdio: "pipe",
			},
		);
	git("init", "-q", "-b", "main");
	writeFileSync(join(dir, "a.txt"), "a");
	git("add", "a.txt");
	git("commit", "-q", "-m", "base");
	git("update-ref", "refs/remotes/origin/main", "HEAD");
	git("checkout", "-q", "-b", "work");
	return dir;
};

const gitCommit = (dir: string): void => {
	writeFileSync(join(dir, "b.txt"), "b");
	execFileSync("git", ["add", "b.txt"], { cwd: dir });
	execFileSync(
		"git",
		["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "work"],
		{ cwd: dir },
	);
};

const failing = () => ({
	status: 1,
	stderr: "",
	stdout: "FAIL broken.test.ts",
});

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./agent-hook-stop.ts", "./agent-hook-stop-is-changed.ts"], {
	query: "?raw",
});

describe("agentHookStop", () => {
	it("lets a stop through when nothing changed", () => {
		let calls = 0;
		const run = () => {
			calls += 1;
			return failing();
		};
		expect(agentHookStop(gitRepoMake(), run)).toBe("");
		expect(calls).toBe(0);
	});

	it("blocks a stop on a committed but broken change", () => {
		const dir = gitRepoMake();
		gitCommit(dir);
		expect(agentHookStop(dir, failing)).toContain("FAIL broken.test.ts");
	});

	it("blocks a stop on an uncommitted broken change", () => {
		const dir = gitRepoMake();
		writeFileSync(join(dir, "a.txt"), "changed");
		expect(agentHookStop(dir, failing)).toContain("FAIL broken.test.ts");
	});

	it("lets a committed change through when every check passes", () => {
		const dir = gitRepoMake();
		gitCommit(dir);
		expect(
			agentHookStop(dir, () => ({ status: 0, stderr: "", stdout: "" })),
		).toBe("");
	});
});
