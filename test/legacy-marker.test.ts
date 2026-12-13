import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./repo-root.ts";

// docs/agents/workflow.md: a pattern that must linger during a migration is marked
// `// legacy: do not copy, see #<issue>`. A marker without that wording tells an agent nothing,
// so this test fails on any `legacy:` comment that does not read exactly so.
const markerComment = /(?:\/\/|#)\s*legacy:/i;
const markerValid = /^(?:\/\/|#) legacy: do not copy, see #\d+$/;

const legacyMarkerProblems = (
	files: readonly { name: string; text: string }[],
): string[] =>
	files.flatMap(({ name, text }) =>
		text
			.split("\n")
			.map((line, index) => ({ line: line.trim(), number: index + 1 }))
			.filter(({ line }) => markerComment.test(line))
			.filter(({ line }) => !markerValid.test(line))
			.map(
				({ line, number }) =>
					`${name}:${number} reads "${line}", want "// legacy: do not copy, see #<issue>"`,
			),
	);

const roots = [".github", "apps", "packages", "scripts", "test", "site"];
const skipped = /(^|\/)(node_modules|dist|build|\.react-router)\//;

// The files git knows (tracked or not ignored): walking the folders would read every file of node_modules, which
// took longer than the test's timeout on a CI runner after an install.
const filesRead = (): { name: string; text: string }[] =>
	[
		execFileSync(
			"git",
			[
				"ls-files",
				"--cached",
				"--others",
				"--exclude-standard",
				"--",
				...roots,
			],
			{ cwd: repoRoot, encoding: "utf8", maxBuffer: 1 << 28 },
		)
			.split("\n")
			.filter(Boolean),
	].flatMap((names) =>
		names
			.filter(
				(name) =>
					/\.(?:tsx?|mjs|ya?ml|sh)$/.test(name) &&
					!skipped.test(name) &&
					name !== "test/legacy-marker.test.ts",
			)
			.map((name) => ({
				name,
				text: readFileSync(path.join(repoRoot, name), "utf8"),
			})),
	);

describe("legacy markers", () => {
	it("flags a marker that does not say do not copy and name an issue", () => {
		const problems = legacyMarkerProblems([
			{
				name: "a.ts",
				text: "// legacy: old way\n// legacy: do not copy, see #12\n// legacy: do not copy, see <issue>\n",
			},
		]);
		expect(problems).toHaveLength(2);
		expect(problems[0]).toContain("a.ts:1");
		expect(problems[1]).toContain("a.ts:3");
	});

	it("accepts a hash comment in a workflow or script", () => {
		expect(
			legacyMarkerProblems([
				{ name: "a.yml", text: "# legacy: do not copy, see #7\n" },
			]),
		).toEqual([]);
	});

	it("finds no malformed legacy marker in the repository", () => {
		expect(legacyMarkerProblems(filesRead())).toEqual([]);
	});
});
