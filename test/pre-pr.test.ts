import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { prPreCheck } from "../scripts/pr-pre-check.ts";

const file = (path: string, added = 1, deleted = 0) => ({
	added,
	deleted,
	path,
});

describe("pre-pr", () => {
	it("fails a diff over 1,500 lines and ignores lockfiles and changelogs", () => {
		const big = prPreCheck([file("apps/app/src/a.ts", 1600)]);
		expect(big[0]?.level).toBe("fail");
		const generated = prPreCheck([
			file("pnpm-lock.yaml", 5000),
			file("packages/x/CHANGELOG.md", 900),
			file("apps/app/src/a.ts", 10),
		]);
		expect(generated[0]).toEqual({ level: "ok", text: "10 changed lines" });
	});

	it("warns when a Package's source changed without a changeset", () => {
		expect(prPreCheck([file("packages/queue/src/a.ts")])[1]?.level).toBe(
			"warn",
		);
		expect(
			prPreCheck([
				file("packages/queue/src/a.ts"),
				file(".changeset/quiet-owls-sing.md"),
			])[1]?.level,
		).toBe("ok");
		expect(prPreCheck([file("packages/queue/src/a.test.ts")])[1]?.level).toBe(
			"ok",
		);
	});

	it("skips the model review for a Markdown-only diff", () => {
		expect(prPreCheck([file("docs/a.md")])[2]?.text).toContain("skip");
		expect(
			prPreCheck([file("docs/a.md"), file("scripts/b.ts")])[2]?.text,
		).toContain("Sonnet");
	});

	it("prints the computed risk tier from the changed paths", () => {
		expect(prPreCheck([file("docs/a.md")])[3]?.text).toContain(
			"risk tier: Low",
		);
		expect(prPreCheck([file("scripts/b.ts")])[3]?.text).toContain(
			"risk tier: Medium",
		);
		expect(
			prPreCheck([file("docs/a.md"), file("AGENTS.md")])[3]?.text,
		).toContain("risk tier: High (AGENTS.md)");
		expect(prPreCheck([file("AGENTS.md")])[3]?.text).toContain(
			"`## Why this is safe`",
		);
	});
});

describe("pre-pr --body-file", () => {
	it("runs the pr-tier and pr-evidence checks on a body file, so a body fails before the push", () => {
		const dir = mkdtempSync(join(tmpdir(), "pre-pr-"));
		const bad = join(dir, "bad.md");
		const good = join(dir, "good.md");
		writeFileSync(bad, "## What changed and why\n\nx\n");
		writeFileSync(
			good,
			"## Risk tier\n\nMedium\n\n## Evidence\n\n```\n$ pnpm check\nok\n```\n",
		);
		const run = (body: string) =>
			spawnSync(
				process.execPath,
				[
					"scripts/pre-pr.ts",
					"--base",
					"HEAD",
					"--body-file",
					body,
					"--title",
					"✨ x",
				],
				{ cwd: join(import.meta.dirname, ".."), encoding: "utf8" },
			);
		expect(run(bad).stdout).toContain("fail: the body has no `## Evidence`");
		expect(run(bad).status).toBe(1);
		expect(run(good).stdout).not.toContain("fail:");
	});
});
