import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentHookCommandIsPush } from "../scripts/agent-hook-command-is-push.ts";
import { agentHookFormat } from "../scripts/agent-hook-format.ts";
import { agentHookGitPushIsSkipped } from "../scripts/agent-hook-git-push-is-skipped.ts";
import { agentHookInputParse } from "../scripts/agent-hook-input-parse.ts";
import { agentHookPrCreate } from "../scripts/agent-hook-pr-create.ts";
import { agentHookPush } from "../scripts/agent-hook-push.ts";
import { agentHookReviewRecord } from "../scripts/agent-hook-review-record.ts";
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

	it("reads the edited file and the stop flag from the hook payload", () => {
		expect(
			agentHookInputParse(
				JSON.stringify({
					stop_hook_active: true,
					tool_input: { file_path: "a.ts" },
				}),
			),
		).toEqual({
			command: null,
			commandName: null,
			filePath: "a.ts",
			skill: null,
			stopHookActive: true,
		});
		expect(agentHookInputParse("")).toEqual({
			command: null,
			commandName: null,
			filePath: null,
			skill: null,
			stopHookActive: false,
		});
	});

	it("keeps the failing lines of a failed run", () => {
		const out = ["noise", "FAIL foo.test.ts > does a thing", "more noise"].join(
			"\n",
		);
		const summary = agentHookSummaryWrite(out);
		expect(summary).toContain("FAIL foo.test.ts > does a thing");
		expect(summary).not.toContain("noise");
	});

	it("is silent when Biome passes and reports what it could not fix", () => {
		const run = (status: number) => () => ({
			status,
			stderr: "",
			stdout: "noDebugger",
		});
		expect(agentHookFormat({ filePath: "a.ts", root, run: run(0) })).toBe("");
		const message = agentHookFormat({ filePath: "a.ts", root, run: run(1) });
		expect(message).toContain("could not fix");
		expect(message).toContain("noDebugger");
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

	it("tells a git push apart from other commands", () => {
		for (const command of [
			"git push -u origin claude/topic",
			"cd /repo && git push",
			"git -C /repo push origin topic",
			"git -c core.x=y push",
			"git commit -m x; git push",
			"/usr/bin/git push",
			'bash -c "git push"',
			"git --git-dir .git push origin topic",
		]) {
			expect(agentHookCommandIsPush(command)).toBe(true);
		}
		for (const command of [
			"git status",
			"git commit -m 'push it'",
			"echo git pushed",
			"pnpm push",
			"gh api repos/n8io/baseline/pulls",
		]) {
			expect(agentHookCommandIsPush(command)).toBe(false);
		}
	});

	it("blocks a push until /security-review ran on the code in HEAD", () => {
		const dir = gitRepoMake();
		gitCommit(dir);
		expect(agentHookPush(dir, "git status")).toBe("");
		expect(agentHookPush(dir, "git push -u origin work")).toContain(
			"Push blocked",
		);
		expect(
			agentHookReviewRecord(dir, { commandName: null, skill: "simplify" }),
		).toMatch(/^[0-9a-f]{40}$/);
		expect(agentHookPush(dir, "git push")).toContain(
			"Missing or stale: /code-review, /security-review.",
		);
		for (const skill of ["code-review", "security-review"]) {
			agentHookReviewRecord(dir, { commandName: null, skill });
		}
		expect(agentHookPush(dir, "git push -u origin work")).toBe("");
		writeFileSync(join(dir, "b.txt"), "fixed");
		execFileSync("git", ["add", "b.txt"], { cwd: dir });
		execFileSync(
			"git",
			[
				"-c",
				"user.name=t",
				"-c",
				"user.email=t@t",
				"commit",
				"-q",
				"-m",
				"fix",
			],
			{ cwd: dir },
		);
		// The one-line fix keeps both quality reviews valid, so only the exact-code review is stale.
		expect(agentHookPush(dir, "git push")).toContain(
			"Missing or stale: /security-review.",
		);
		expect(
			agentHookReviewRecord(dir, {
				commandName: "security-review",
				skill: null,
			}),
		).toMatch(/^[0-9a-f]{40}$/);
		expect(agentHookPush(dir, "git push")).toBe("");
	});

	it("points a missing origin/HEAD at origin/main when /security-review loads", () => {
		const dir = gitRepoMake();
		const originHead = () =>
			execFileSync("git", ["symbolic-ref", "-q", "refs/remotes/origin/HEAD"], {
				cwd: dir,
				encoding: "utf8",
			}).trim();
		expect(originHead).toThrow();
		agentHookReviewRecord(dir, { commandName: null, skill: "security-review" });
		expect(originHead()).toBe("refs/remotes/origin/main");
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
