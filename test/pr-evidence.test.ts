import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { prEvidenceCheck } from "../scripts/pr-evidence-check.ts";
import { repoRoot } from "./repo-root.ts";

const fence = "```";
const withEvidence = (evidence: string) =>
	`## What changed and why\n\nA thing.\n\n## Evidence\n\n${evidence}\n\n## Explainer\n\nWhy.\n`;

describe("pr evidence", () => {
	it("passes an Evidence section with a code block", () => {
		expect(
			prEvidenceCheck(
				withEvidence(`ran it:\n\n${fence}\n$ pnpm check\nok\n${fence}`),
			),
		).toEqual([]);
	});

	it("passes when Evidence is the last section", () => {
		expect(
			prEvidenceCheck(`## Evidence\n${fence}sh\n$ pnpm check\nok\n${fence}`),
		).toEqual([]);
	});

	it("fails a body with no Evidence section", () => {
		expect(prEvidenceCheck("## What changed and why\n\nA thing.")).toEqual([
			"the body has no `## Evidence` section",
		]);
	});

	it("fails the template's own comment, left as it was", () => {
		expect(
			prEvidenceCheck(withEvidence("<!-- Commands you ran with output. -->")),
		).toEqual(["the `## Evidence` section is empty"]);
	});

	it("fails prose with no code block", () => {
		expect(
			prEvidenceCheck(withEvidence("I ran the tests, all green.")),
		).toEqual([expect.stringContaining("no code block")]);
	});

	it("fails a code block with output but no command line", () => {
		expect(
			prEvidenceCheck(withEvidence(`${fence}\nall 12 tests passed\n${fence}`)),
		).toEqual([expect.stringContaining("no code block")]);
	});

	it("fails a code block with a command line but no output", () => {
		expect(
			prEvidenceCheck(withEvidence(`${fence}\n$ pnpm check\n${fence}`)),
		).toEqual([expect.stringContaining("no code block")]);
	});

	it("passes when only a later block shows a run", () => {
		expect(
			prEvidenceCheck(
				withEvidence(
					`${fence}\nnotes\n${fence}\n\n${fence}\n$ pnpm check\nok\n${fence}`,
				),
			),
		).toEqual([]);
	});

	it("fails an empty code block", () => {
		expect(prEvidenceCheck(withEvidence(`${fence}\n\n${fence}`))).toEqual([
			expect.stringContaining("no code block"),
		]);
	});

	it("does not take a code block from another section", () => {
		expect(
			prEvidenceCheck(
				`## Evidence\n\nnone\n\n## Explainer\n\n${fence}\nx\n${fence}\n`,
			),
		).toEqual([expect.stringContaining("no code block")]);
	});

	it("exits 1 from the command for a body without evidence", () => {
		const run = spawnSync(
			process.execPath,
			["scripts/pr-evidence-run.ts", "--body", "nothing here"],
			{ cwd: repoRoot, encoding: "utf8" },
		);
		expect(run.status).toBe(1);
		expect(run.stdout).toContain("no `## Evidence` section");
	});
});

describe("pr evidence with a heading inside the code block", () => {
	it("keeps the section open until the real next heading", () => {
		expect(
			prEvidenceCheck(
				withEvidence(`${fence}\n$ pnpm check\n## pasted\nok\n${fence}`),
			),
		).toEqual([]);
	});
});
