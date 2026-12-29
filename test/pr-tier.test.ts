import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { prSectionRead } from "../scripts/pr-section-read.ts";
import { prTierCheck } from "../scripts/pr-tier-check.ts";
import { prTierOf } from "../scripts/pr-tier-of.ts";
import { repoRoot } from "./repo-root.ts";

const high = [
	".github/workflows/ci.yml",
	".github/semgrep/rules.txt",
	".github/zizmor.yml",
	".claude/settings.json",
	"apps/app/.claude/settings.json",
	".devcontainer/Dockerfile",
	"AGENTS.md",
	"apps/app/AGENTS.md",
	"CLAUDE.md",
	"scripts/agent-hook-stop.ts",
	"apps/app/scripts/agent-hook-format.ts",
	"apps/app/migrations/0001_init/migration.sql",
	"packages/authn-server/src/session.ts",
	"apps/app/src/authn.ts",
	"scripts/release-verify.ts",
	".changeset/config.json",
	"scripts/pr-size-run.ts",
	"apps/app/scripts/tests-weakened-check.ts",
	"apps/app/scripts/quality-base-run.ts",
	"docs/agents/security.md",
];

const low = [
	"README.md",
	"docs/agents/review.md",
	"packages/queue/README.md",
	".changeset/quiet-owls-sing.md",
	"packages/queue/src/a.test.ts",
	"apps/app/src/authn.test.ts",
	"packages/authn/src/session.test.ts",
	"apps/app/scripts/pr-size-count.test.ts",
	"test/render/render-and-test.ts",
	"apps/app/lint-plugin-samples/a.txt",
	"apps/app/architecture-test-samples/b.txt",
];

const medium = [
	"packages/queue/src/a.ts",
	"apps/app/src/foo.ts",
	"scripts/pre-pr.ts",
	"package.json",
	"pnpm-lock.yaml",
];

describe("pr tier of", () => {
	it.each(high)("puts %s at High", (path) => {
		expect(prTierOf([path])).toBe("High");
	});

	it.each(low)("puts %s at Low", (path) => {
		expect(prTierOf([path])).toBe("Low");
	});

	it.each(medium)("puts %s at Medium", (path) => {
		expect(prTierOf([path])).toBe("Medium");
	});

	it("takes the highest tier of any path", () => {
		expect(prTierOf(["docs/a.md", "scripts/a.ts"])).toBe("Medium");
		expect(prTierOf(["docs/a.md", "scripts/a.ts", "AGENTS.md"])).toBe("High");
		expect(prTierOf([])).toBe("Low");
	});
});

const section = (tier: string, why = "") =>
	`## Risk tier\n\n<!-- Low | Medium | High -->\n${tier}\n\n${why}## Evidence\n\nx\n`;

describe("pr tier check", () => {
	it("passes the computed tier, and a higher one", () => {
		expect(prTierCheck({ body: section("Low"), paths: ["docs/a.md"] })).toEqual(
			[],
		);
		expect(
			prTierCheck({ body: section("Medium"), paths: ["docs/a.md"] }),
		).toEqual([]);
		expect(
			prTierCheck({ body: section("**medium** (scripts)"), paths: ["a.ts"] }),
		).toEqual([]);
	});

	it("fails a tier below the computed one and names the paths", () => {
		expect(
			prTierCheck({ body: section("Low"), paths: ["docs/a.md", "a.ts"] }),
		).toEqual([
			"the body names the tier Low, but this change is Medium because of a.ts: write Medium as the first word under `## Risk tier`",
		]);
	});

	it("fails a missing or comment-only tier", () => {
		expect(prTierCheck({ body: "## Evidence\n", paths: ["a.ts"] })).toEqual([
			expect.stringContaining("write Medium (or higher)"),
		]);
		expect(
			prTierCheck({
				body: "## Risk tier\n\n<!-- Low, Medium, High -->\n",
				paths: ["a.ts"],
			}),
		).toEqual([expect.stringContaining("no tier under `## Risk tier`")]);
	});

	it("needs a non-empty Why this is safe for a High change", () => {
		const paths = ["AGENTS.md"];
		expect(prTierCheck({ body: section("High"), paths })).toEqual([
			expect.stringContaining("`## Why this is safe` section is missing"),
		]);
		expect(
			prTierCheck({
				body: section(
					"High",
					"## Why this is safe\n\n<!-- Only for High -->\n\n",
				),
				paths,
			}),
		).toEqual([expect.stringContaining("missing or empty")]);
		expect(
			prTierCheck({
				body: section(
					"High",
					"## Why this is safe\n\nNo behaviour change.\n\n",
				),
				paths,
			}),
		).toEqual([]);
	});

	it("reports both failures and caps the path list", () => {
		const paths = Array.from({ length: 8 }, (_, n) => `.claude/skills/${n}.md`);
		const problems = prTierCheck({ body: section("Low"), paths });
		expect(problems).toHaveLength(2);
		expect(problems[0]).toContain("and 3 more");
	});

	it("reads a section without its comments, code fences or other sections", () => {
		expect(
			prSectionRead({
				body: "## A\n\nhi <!-- x -->\n```\n## B\n```\n## B\n\nno\n",
				heading: "A",
			}),
		).toBe("hi");
	});

	it("exits 1 from the command for a body below the tier", () => {
		const run = spawnSync(
			process.execPath,
			["scripts/pr-tier-run.ts", "--base", "HEAD", "--body", ""],
			{ cwd: repoRoot, encoding: "utf8" },
		);
		expect(run.stdout).toContain("risk tier: Low (0 changed files)");
		expect(run.stdout).toContain("no tier under `## Risk tier`");
		expect(run.status).toBe(1);
	});
});
