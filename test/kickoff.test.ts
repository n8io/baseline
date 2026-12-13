import { describe, expect, it } from "vitest";
import { kickoffConflicts, kickoffWrite } from "../scripts/kickoff.ts";

const input = {
	context: "/mnt/project-files/x/context.md",
	gates: "pnpm check",
	issue: 7,
	owns: "src/a.ts",
	repo: "n8io/baseline",
	size: 1500,
	title: "Do a thing",
};

describe("kickoff", () => {
	it("names the issue, context and owned files, and never asks for Fable", () => {
		const text = kickoffWrite(input);
		expect(text).toContain('n8io/baseline#7 "Do a thing"');
		expect(text).toContain("/mnt/project-files/x/context.md");
		expect(text).toContain("Owns: src/a.ts.");
		expect(text).toContain("Never Fable");
		expect(text).not.toMatch(/model fable|Fable 5\.2/);
	});

	it("states the failing-test-first rule and the caps", () => {
		const text = kickoffWrite(input);
		expect(text).toContain("failing test");
		expect(text).toContain("at most 3 CI-fix rounds");
		expect(text).toContain("after 2 failed corrections");
	});

	it("tells the worker to look for in-flight work first", () => {
		expect(kickoffWrite(input)).toContain(
			"no open pull request names this issue",
		);
	});

	it("leaves out Owns when none is given", () => {
		expect(kickoffWrite({ ...input, owns: null })).not.toContain("Owns:");
	});
});

describe("kickoff conflicts", () => {
	const pull = (number: number, title: string, body: string | null) => ({
		body,
		html_url: new URL(`${number}`, "https://github.com/n8io/baseline/pull/")
			.href,
		number,
		title,
	});

	it("names an open pull request that closes the issue", () => {
		expect(kickoffConflicts(input, [pull(50, "Do it", "Closes #7")])).toEqual([
			"https://github.com/n8io/baseline/pull/50 (#50) already references #7",
		]);
	});

	it("matches the issue in a title and as owner/repo#N", () => {
		expect(
			kickoffConflicts(input, [
				pull(1, "Fix #7", null),
				pull(2, "x", "see n8io/baseline#7"),
			]),
		).toHaveLength(2);
	});

	it("ignores longer numbers, paths and other repositories", () => {
		expect(
			kickoffConflicts(input, [
				pull(1, "Fix #70", "Closes #77"),
				pull(2, "x", "see other/repo#7 and github.com/o/r/issues/#7"),
				pull(3, "x", "a#7"),
				pull(4, "x", null),
			]),
		).toEqual([]);
	});
});
