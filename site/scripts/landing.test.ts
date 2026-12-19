import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { landingRead } from "./landing.ts";
import { markdownSectionRead } from "./markdown-section.ts";
import { markdownTableRead } from "./markdown-table.ts";

const readme = readFileSync(
	path.resolve(import.meta.dirname, "../../README.md"),
	"utf8",
);

describe("landingRead", () => {
	it("reads every landing section from the real README", () => {
		const landing = landingRead(readme);

		expect(landing.intro).toMatch(/^A Template, the Packages/);
		expect(landing.start.map((row) => row.command)).toEqual([
			"pnpm app-create",
			"pnpm dev",
		]);
		expect(landing.inside).toHaveLength(9);
		expect(landing.pieces[0]?.piece).toBe("`analytics`");
		expect(landing.packages[0]).toMatchObject({
			name: "analytics",
			runsOn: "OpenPanel",
		});
		expect(landing.project[0]).toEqual({
			command: "`pnpm check`",
			task: "Lint, format check and typecheck",
		});
		expect(landing.heroAlt).toMatch(/^baseline:/);
	});

	it("throws when the README loses a section", () => {
		expect(() => landingRead(readme.replace("## Pieces", "## Parts"))).toThrow(
			/no "## Pieces" section/,
		);
	});

	it("throws when the grid no longer holds nine cells", () => {
		expect(() =>
			landingRead(readme.replace(/<td width="33%"[\s\S]*?<\/td>/, "")),
		).toThrow(/expected 9 cells/);
	});
});

describe("markdown readers", () => {
	it("stops a section at the next heading outside a code fence", () => {
		const text = "## A\n```\n## not a heading\n```\ntext\n## B\nother";

		expect(markdownSectionRead(text, "A")).toBe(
			"```\n## not a heading\n```\ntext",
		);
	});

	it("reads table rows without the header and separator", () => {
		expect(markdownTableRead("| a | b |\n| - | - |\n| 1 | 2 |")).toEqual([
			["1", "2"],
		]);
	});
});
