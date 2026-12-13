import { describe, expect, it } from "vitest";
import { guardrailPathsMatch } from "./guardrail-paths-match.ts";

describe("guardrailPathsMatch", () => {
	it("names only the changed files on a guardrail path", () => {
		expect(
			guardrailPathsMatch({
				files: [
					"biome.json",
					"docs/a.md",
					".github/workflows/ci.yml",
					"src/.claude/x",
					"vitest.config.ts",
				],
				patterns: [".github/**", "**/.claude/**", "biome.json", "vitest*.ts"],
			}),
		).toEqual([
			"biome.json",
			".github/workflows/ci.yml",
			"src/.claude/x",
			"vitest.config.ts",
		]);
	});
});
