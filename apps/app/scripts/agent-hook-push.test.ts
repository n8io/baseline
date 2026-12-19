import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentHookPush } from "./agent-hook-push.ts";
import { agentHookReviewRecord } from "./agent-hook-review-record.ts";

// The files this test runs, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	[
		"./agent-hook-push.ts",
		"./agent-hook-review-record.ts",
		"./agent-hook-review-state.ts",
		"./agent-hook-git-out.ts",
		"./agent-hook-origin-head-set.ts",
	],
	{ query: "?raw" },
);

const git = (dir: string, ...args: string[]): string =>
	execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
		cwd: dir,
		encoding: "utf8",
		stdio: "pipe",
	});

const commit = (dir: string, text: string): void => {
	writeFileSync(join(dir, "a.txt"), text);
	git(dir, "add", "a.txt");
	git(dir, "commit", "-q", "-m", text);
};

// A repo with `origin/main` and no `origin/HEAD`, as a cloud clone has.
const gitRepoMake = (): string => {
	const dir = mkdtempSync(join(tmpdir(), "agent-hook-push-"));
	git(dir, "init", "-q", "-b", "main");
	commit(dir, "base");
	git(dir, "update-ref", "refs/remotes/origin/main", "HEAD");
	git(dir, "checkout", "-q", "-b", "work");
	commit(dir, "work");
	return dir;
};

const review = { commandName: null, skill: "security-review" };

describe("agentHookPush", () => {
	it("lets commands other than a push through", () => {
		expect(agentHookPush(gitRepoMake(), "git status")).toBe("");
	});

	it("blocks a push until /security-review loads on the code in HEAD", () => {
		const dir = gitRepoMake();
		expect(agentHookPush(dir, "git push -u origin work")).toContain(
			"Push blocked",
		);
		expect(
			agentHookReviewRecord(dir, { commandName: null, skill: "simplify" }),
		).toBeNull();
		expect(agentHookPush(dir, "git push")).toContain("Push blocked");
		expect(agentHookReviewRecord(dir, review)).toMatch(/^[0-9a-f]{40}$/);
		expect(agentHookPush(dir, "git push -u origin work")).toBe("");
	});

	it("blocks again once the code changes after the review", () => {
		const dir = gitRepoMake();
		agentHookReviewRecord(dir, review);
		commit(dir, "fix");
		expect(agentHookPush(dir, "git push")).toContain("Push blocked");
		agentHookReviewRecord(dir, {
			commandName: "/security-review",
			skill: null,
		});
		expect(agentHookPush(dir, "git push")).toBe("");
	});

	it("keeps a review across a reworded commit", () => {
		const dir = gitRepoMake();
		agentHookReviewRecord(dir, review);
		git(dir, "commit", "-q", "--amend", "-m", "reworded");
		expect(agentHookPush(dir, "git push")).toBe("");
	});

	it("points a missing origin/HEAD at origin/main as the review loads", () => {
		const dir = gitRepoMake();
		expect(() =>
			git(dir, "symbolic-ref", "-q", "refs/remotes/origin/HEAD"),
		).toThrow();
		agentHookReviewRecord(dir, review);
		expect(
			git(dir, "symbolic-ref", "-q", "refs/remotes/origin/HEAD").trim(),
		).toBe("refs/remotes/origin/main");
	});
});
