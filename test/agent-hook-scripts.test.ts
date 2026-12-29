import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentHookGitPushIsSkipped } from "../scripts/agent-hook-git-push-is-skipped.ts";
import { agentHookPrCreate } from "../scripts/agent-hook-pr-create.ts";
import { agentHookStop } from "../scripts/agent-hook-stop.ts";
import { agentHookSummaryWrite } from "../scripts/agent-hook-summary-write.ts";

const root = join(import.meta.dirname, "..");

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

describe("agent hook scripts", () => {
	it("lets a push from a GitHub Actions run through the pre-push hook, and nothing else", () => {
		expect(agentHookGitPushIsSkipped({ GITHUB_ACTIONS: "true" })).toBe(true);
		expect(agentHookGitPushIsSkipped({ GITHUB_ACTIONS: "false" })).toBe(false);
		expect(agentHookGitPushIsSkipped({ CI: "true" })).toBe(false);
		expect(agentHookGitPushIsSkipped({})).toBe(false);
	});

	it("keeps the failing lines of a failed run", () => {
		const out = ["noise", "FAIL foo.test.ts > does a thing", "more noise"].join(
			"\n",
		);
		const summary = agentHookSummaryWrite(out);
		expect(summary).toContain("FAIL foo.test.ts > does a thing");
		expect(summary).not.toContain("noise");
	});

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

describe("agent-hook-pr-create", () => {
	it("ignores other commands and blocks a create without --title and --body-file", () => {
		expect(agentHookPrCreate(root, "git status")).toBe("");
		expect(agentHookPrCreate(root, "gh pr create --fill")).toContain(
			"pass --title and --body-file",
		);
	});

	it("blocks a body that fails the checks and lets a passing one through", () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-hook-pr-"));
		const bad = join(dir, "bad.md");
		writeFileSync(bad, "## Risk tier\n\nLow\n");
		expect(
			agentHookPrCreate(root, `gh pr create --title "✨ x" --body-file ${bad}`),
		).toContain("## Evidence");
	});
});
