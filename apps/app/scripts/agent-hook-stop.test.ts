import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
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
import.meta.glob(
	[
		"./agent-hook-stop.ts",
		"./agent-hook-stop-is-changed.ts",
		"./agent-hook-git-out.ts",
	],
	{
		query: "?raw",
	},
);

// Each fixture repo is built once, before the tests, so the git spawns (slow on a busy runner) sit in
// the hook and not inside a test's 5 s limit. A test then copies the directory instead of spawning git.
const fixtureCopy = (fixture: string): string => {
	const dir = mkdtempSync(join(tmpdir(), "agent-hook-stop-copy-"));
	cpSync(fixture, dir, { recursive: true });
	return dir;
};

describe("agentHookStop", () => {
	let cleanFixture = "";
	let committedFixture = "";

	beforeAll(() => {
		cleanFixture = gitRepoMake();
		committedFixture = fixtureCopy(cleanFixture);
		gitCommit(committedFixture);
	});

	it("lets a stop through when nothing changed", () => {
		let calls = 0;
		const run = () => {
			calls += 1;
			return failing();
		};
		expect(agentHookStop(fixtureCopy(cleanFixture), run)).toBe("");
		expect(calls).toBe(0);
	});

	it("blocks a stop on a committed but broken change", () => {
		const dir = fixtureCopy(committedFixture);
		expect(agentHookStop(dir, failing)).toContain("FAIL broken.test.ts");
	});

	it("blocks a stop on an uncommitted broken change", () => {
		const dir = fixtureCopy(cleanFixture);
		writeFileSync(join(dir, "a.txt"), "changed");
		expect(agentHookStop(dir, failing)).toContain("FAIL broken.test.ts");
	});

	it("lets a committed change through when every check passes", () => {
		const dir = fixtureCopy(committedFixture);
		expect(
			agentHookStop(dir, () => ({ status: 0, stderr: "", stdout: "" })),
		).toBe("");
	});
});
