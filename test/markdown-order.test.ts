import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { markdownOrderViolations } from "../scripts/markdown-order-violations.ts";

// Docs that list names where the order carries no meaning (Packages, pieces) keep them alphabetical;
// docs/agents/readmes.md has the rule. A list whose order matters carries `<!-- ordered: why -->`.
const root = resolve(import.meta.dirname, "..");
const files = globSync("**/*.md", {
	cwd: root,
	exclude: (path) => /node_modules|\.changeset|CHANGELOG/.test(path),
});

describe("lists of names in Markdown", () => {
	it("recognises an unsorted table, a sorted one and an ordered one", () => {
		const table = (rows: string[]) =>
			[
				"| Name | Does |",
				"| --- | --- |",
				...rows.map((r) => `| \`${r}\` | x |`),
			].join("\n");

		expect(markdownOrderViolations(table(["b", "a"]))).toHaveLength(1);
		expect(markdownOrderViolations(table(["a", "b"]))).toHaveLength(0);
		expect(
			markdownOrderViolations(
				`<!-- ordered: steps -->\n\n${table(["b", "a"])}`,
			),
		).toHaveLength(0);
		expect(markdownOrderViolations("- `b`\n- `a`\n- `c`")).toHaveLength(1);
	});

	it("are alphabetical in every Markdown file", () => {
		const unsorted = files.flatMap((file) =>
			markdownOrderViolations(readFileSync(resolve(root, file), "utf8")).map(
				(found) =>
					`${file}:${found.line} should be ${found.expected.join(", ")}`,
			),
		);

		expect(unsorted).toEqual([]);
	});
});
