import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	docBlocksFormatDrop,
	docBlocksPatchedRead,
	docBlocksRead,
} from "./doc-blocks-read.ts";

// apps/app/docs/agents/child-list.md quotes render/second-context/child-list.patch, which the
// render-and-test job applies to a generated quiz and then checks and tests. Each ts block starts
// with `// <path>` and must appear in one hunk of that file; the code of a list item about the Model or
// the API must appear in the file its section names.
const text = readFileSync(
	new URL("../apps/app/docs/agents/child-list.md", import.meta.url),
	"utf8",
);
const context = "src/contexts/school";

const patchHolds = (path: string, code: string): boolean =>
	docBlocksPatchedRead("child-list.patch", path).some((hunk) =>
		docBlocksFormatDrop(hunk).includes(docBlocksFormatDrop(code)),
	);

const itemCodesRead = (heading: string): string[] => {
	const [, section = ""] = text.split(`\n## ${heading}\n`);
	return [...(section.split("\n## ")[0] ?? "").matchAll(/^- .*$/gm)].flatMap(
		([line]) =>
			[...line.matchAll(/`([^`]*questions: [^`]*)`/g)].map(
				([, code = ""]) => code,
			),
	);
};

describe("docs/agents/child-list.md", () => {
	const blocks = docBlocksRead(text);

	it("names the file of every ts block", () => {
		expect(blocks).not.toEqual([]);
		expect(blocks.map(({ path }) => path)).not.toContain(undefined);
	});

	it.each(blocks)("quotes $path as the patch has it", ({ code, path = "" }) => {
		expect(code.trim()).not.toBe("");
		expect(patchHolds(path, code)).toBe(true);
	});

	it.each([
		["The Model", `${context}/domain/quiz.ts`],
		["The API", `${context}/adapters/inbound/quiz-routes.ts`],
	])("lists in %s only code of %s", (heading, path) => {
		const codes = itemCodesRead(heading);
		expect(codes.length).toBeGreaterThan(0);
		expect(codes.filter((code) => !patchHolds(path, code))).toEqual([]);
	});
});
