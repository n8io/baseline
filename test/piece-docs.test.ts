import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pieceNames } from "../apps/app/scripts/pieces-names.ts";
import { repoRoot } from "./repo-root.ts";

// docs/agents/template.md: a new piece is named by hand in the Template's CONTEXT.md, its README,
// the root README's pieces table and the pieces page. A piece missing from one leaves a doc that
// says the stack has fewer pieces than it does. `scripts/readme-svg/root-pieces.ts` is left out on
// purpose: it draws eight pieces in four recipes, not all of them.
const read = (path: string): string => readFileSync(repoRoot + path, "utf8");

// The text from a line that starts with `start` to the next blank line.
const paragraphFrom = (text: string, start: string): string => {
	const from = text.indexOf(start);
	const rest = from === -1 ? "" : text.slice(from);
	const end = rest.indexOf("\n\n");
	return end === -1 ? rest : rest.slice(0, end);
};

const missingFrom = (text: string, names: readonly string[]): string[] =>
	names.filter((name) => !text.includes(`\`${name}\``));

const sources: readonly { file: string; text: string; where: string }[] = [
	{
		file: "apps/app/CONTEXT.md",
		text: paragraphFrom(read("apps/app/CONTEXT.md"), "**Piece**:"),
		where: "the **Piece** entry",
	},
	{
		file: "apps/app/README.md",
		text: paragraphFrom(
			read("apps/app/README.md"),
			"Every request is one trace",
		),
		where: "the sentence that says which parts are pieces",
	},
	{
		file: "README.md",
		text: read("README.md")
			.split("\n")
			.filter((line) => line.startsWith("| `"))
			.join("\n"),
		where: "the pieces table",
	},
	{
		file: "apps/app/docs/agents/pieces.md",
		text: read("apps/app/docs/agents/pieces.md")
			.split("\n")
			.filter((line) => line.startsWith("`pnpm piece-remove "))
			.map((line) => line.replace("pnpm piece-remove ", ""))
			.join("\n"),
		where: "a section with its `pnpm piece-remove <piece>` line",
	},
];

describe("pieces named in the docs", () => {
	it("reads the pieces", () => {
		expect(pieceNames.length).toBeGreaterThan(5);
	});

	it("names every piece in the Template's docs and both READMEs", () => {
		expect(
			sources.flatMap(({ file, text, where }) =>
				missingFrom(text, pieceNames).map(
					(name) =>
						`${file}: piece \`${name}\` is not in ${where}. docs/agents/template.md lists where a new piece is named by hand.`,
				),
			),
		).toEqual([]);
	});

	it("finds a piece missing from a text", () => {
		expect(missingFrom("`ui` and `live`", ["ui", "cache"])).toEqual(["cache"]);
	});
});
