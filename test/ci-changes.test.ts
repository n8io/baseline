import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { workflowRead, workflowReadBlock } from "./workflow-read.ts";

// The script of ci.yml's `changes` job, run as the runner runs it, so what it skips is what these cases say.
const changes = workflowReadBlock(workflowRead("ci.yml"), "changes");
const script = changes
	.slice(changes.indexOf("run: |\n") + "run: |\n".length)
	.replaceAll(/^ {10}/gm, "");

// `git diff --name-only` is the script's only read of the repository, so a function stands in for git.
const codeOf = (paths: string[]): string => {
	using work = mkdtempDisposableSync(join(tmpdir(), "ci-changes-"));
	const output = join(work.path, "output");
	execFileSync(
		"bash",
		["-e", "-c", `git() { printf '%s\\n' "$PATHS"; }\n${script}`],
		{
			env: {
				...process.env,
				BASE: "base",
				GITHUB_OUTPUT: output,
				HEAD_REF: "feature",
				PATHS: paths.join("\n"),
			},
		},
	);
	return /^code=(.*)$/m.exec(readFileSync(output, "utf8"))?.[1] ?? "";
};

describe("ci.yml skips the jobs that build the app", () => {
	it.each([
		"docs/agents/review.md",
		"packages/id/README.md",
		"quality-ratchet.json",
		"site/src/pages/index.astro",
		"test/naming.test.ts",
		"packages/id/src/id-create.test.ts",
	])("when a diff holds only %s, which cannot reach the app", (path) => {
		expect(codeOf([path])).toBe("false");
	});

	it.each([
		"apps/app/AGENTS.md",
		"apps/app/src/server.test.ts",
		"packages/id/src/id-create.ts",
		"packages/id/package.json",
		"test/render/api-only.ts",
		"test/render/second-context/files/quiz.test.ts",
		"test/workflow-read.ts",
		"vitest.config.ts",
		".github/workflows/app-ci.yml",
		"pnpm-lock.yaml",
	])("but not when it holds %s", (path) => {
		expect(codeOf([path])).toBe("true");
	});

	it("nor when one file of several can reach it", () => {
		expect(codeOf(["quality-ratchet.json", "scripts/app-render.ts"])).toBe(
			"true",
		);
	});
});
