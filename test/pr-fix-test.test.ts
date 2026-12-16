import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { prFixTestCheck } from "../scripts/pr-fix-test-check.ts";
import { prFixTestCommitsRead } from "../scripts/pr-fix-test-commits-read.ts";
import { prFixTestTitleIsFix } from "../scripts/pr-fix-test-title-is-fix.ts";
import { repoRoot } from "./repo-root.ts";

const test = "src/a.test.ts";
const commit = (sha: string, ...files: string[]) => ({ files, sha });
const fix = "🐛 Fix the thing";

describe("pr fix test title", () => {
	it.each(["🐛 Fix", "\u{1F41B}️ Fix", "🚑 Hotfix", "🚑️ Hotfix"])(
		"takes %s as a bug fix",
		(title) => {
			expect(prFixTestTitleIsFix(title)).toBe(true);
		},
	);

	it.each(["✨ Add", "📝 Docs", "Fix the 🐛", ""])("skips %s", (title) => {
		expect(prFixTestTitleIsFix(title)).toBe(false);
	});
});

describe("pr fix test check", () => {
	it("passes a failing test committed first, alone, then the fix", () => {
		expect(
			prFixTestCheck({
				body: "",
				commits: [
					commit("aaaaaaaa", test),
					commit("bbbbbbbb", "src/a.ts", "src/b.test.ts"),
				],
				title: fix,
			}),
		).toEqual([]);
	});

	it("skips a pull request that is not a bug fix, and one with no commits", () => {
		expect(
			prFixTestCheck({
				body: "",
				commits: [commit("aaaaaaaa", "src/a.ts")],
				title: "✨ Add a thing",
			}),
		).toEqual([]);
		expect(prFixTestCheck({ body: "", commits: [], title: fix })).toEqual([]);
	});

	it("fails a first commit that carries the fix, and says to commit the test alone", () => {
		expect(
			prFixTestCheck({
				body: "",
				commits: [commit("aaaaaaaa", test, "src/a.ts")],
				title: fix,
			}),
		).toEqual([
			expect.stringContaining(
				"the first commit aaaaaaa must be the failing test alone, but it changes non-test files (src/a.ts): commit the test that reproduces the bug first, alone",
			),
		]);
	});

	it("passes a fix no test can reproduce when the body says why", () => {
		expect(
			prFixTestCheck({
				body: "## No failing test\n\nThe bug is a wrong path in a workflow file.\n",
				commits: [commit("aaaaaaaa", ".github/workflows/ci.yml")],
				title: fix,
			}),
		).toEqual([]);
		expect(
			prFixTestCheck({
				body: "## No failing test\n\n<!-- say why -->\n",
				commits: [commit("aaaaaaaa", ".github/workflows/ci.yml")],
				title: fix,
			}),
		).toEqual([expect.stringContaining("## No failing test")]);
	});

	it("reads a path written in bold or at the end of a sentence, and keeps a ### inside its section", () => {
		expect(
			prFixTestCheck({
				body: `## Failing test changed\n\n### Why\n\n**${test}**: it asserted the wrong status code.\n`,
				commits: [commit("aaaaaaaa", test), commit("bbbbbbbb", test)],
				title: fix,
			}),
		).toEqual([]);
	});

	it("fails a first commit with no test file", () => {
		expect(
			prFixTestCheck({
				body: "",
				commits: [commit("aaaaaaaa", "src/a.ts")],
				title: fix,
			}),
		).toEqual([expect.stringContaining("changes no test file")]);
	});

	it("fails a later commit that edits the failing test, naming the path to write", () => {
		expect(
			prFixTestCheck({
				body: "",
				commits: [commit("aaaaaaaa", test), commit("bbbbbbbb", test)],
				title: fix,
			}),
		).toEqual([
			`${test} is the failing test from aaaaaaa and bbbbbbb changed it: do not edit it after that commit (move the change into the fix), or name \`${test}\` under \`## Failing test changed\` in the body and say why the first version was wrong`,
		]);
	});

	it("excuses an edit the body names with a reason, and only that path", () => {
		const commits = [
			commit("aaaaaaaa", test, "src/b.test.ts"),
			commit("bbbbbbbb", test, "src/b.test.ts"),
		];
		expect(
			prFixTestCheck({
				body: `## Failing test changed\n\n- \`${test}\`: it asserted the wrong status code\n`,
				commits,
				title: fix,
			}),
		).toEqual([expect.stringContaining("src/b.test.ts is the failing test")]);
		expect(
			prFixTestCheck({
				body: `## Failing test changed\n\n${test}, src/b.test.ts: both asserted the wrong status\n`,
				commits,
				title: fix,
			}),
		).toEqual([]);
	});

	it("fails a named path with no reason, and ignores a section left as a comment", () => {
		const commits = [commit("aaaaaaaa", test), commit("bbbbbbbb", test)];
		expect(
			prFixTestCheck({
				body: `## Failing test changed\n\n${test}\n`,
				commits,
				title: fix,
			}),
		).toEqual([expect.stringContaining("gives no reason")]);
		expect(
			prFixTestCheck({
				body: `## Failing test changed\n\n<!-- ${test}: because -->\n`,
				commits,
				title: fix,
			}),
		).toEqual([expect.stringContaining("is the failing test from")]);
	});
});

const git = (cwd: string, ...args: string[]): string =>
	execFileSync("git", args, { cwd, encoding: "utf8" });

const repoMake = (): string => {
	const dir = mkdtempSync(join(tmpdir(), "pr-fix-test-"));
	git(dir, "init", "-q", "-b", "main");
	git(dir, "config", "user.email", "t@example.com");
	git(dir, "config", "user.name", "t");
	git(dir, "config", "commit.gpgsign", "false");
	return dir;
};

const commitMake = (dir: string, message: string, files: string[]): void => {
	for (const file of files) {
		mkdirSync(dirname(join(dir, file)), { recursive: true });
		writeFileSync(join(dir, file), `${message}\n`, { flag: "a" });
	}
	git(dir, "add", ".");
	git(dir, "commit", "-q", "-m", message);
};

describe("pr fix test commits", () => {
	it("lists the branch's own commits oldest first, without merges, and exits 1 for a late fix", () => {
		const dir = repoMake();
		commitMake(dir, "base", ["README.md"]);
		git(dir, "checkout", "-q", "-b", "fix");
		commitMake(dir, "fix and test together", ["src/a.ts", "src/a.test.ts"]);
		git(dir, "checkout", "-q", "main");
		commitMake(dir, "main moves", ["other.md"]);
		git(dir, "checkout", "-q", "fix");
		git(dir, "merge", "-q", "--no-edit", "main");
		commitMake(dir, "more", ["src/b.ts"]);

		const commits = prFixTestCommitsRead({
			base: "main",
			cwd: dir,
			head: "HEAD",
		});
		expect(commits.map(({ files }) => files)).toEqual([
			["src/a.test.ts", "src/a.ts"],
			["src/b.ts"],
		]);

		const run = spawnSync(
			process.execPath,
			[
				join(repoRoot, "scripts/pr-fix-test-run.ts"),
				"--base",
				"main",
				"--title=🐛 Fix a",
				"--body=## Evidence\n",
			],
			{ cwd: dir, encoding: "utf8" },
		);
		expect(run.stdout).toContain("fail: the first commit");
		expect(run.status).toBe(1);
	});

	it("exits 0 and says why for a title that is not a bug fix", () => {
		const run = spawnSync(
			process.execPath,
			["scripts/pr-fix-test-run.ts", "--title", "✨ Add a thing"],
			{ cwd: repoRoot, encoding: "utf8" },
		);
		expect(run.stdout).toContain("ok: not a bug fix");
		expect(run.status).toBe(0);
	});
});
