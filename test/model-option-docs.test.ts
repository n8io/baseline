import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelOptions } from "../apps/app/scripts/model-create-options.ts";
import { repoRoot } from "./repo-root.ts";

// docs/agents/template.md: a new `model-create` option is named in the options list of
// context-create.md, the **Option** entry of CONTEXT.md and the render test, which makes one
// `--bare` context per option. An option missing from one leaves a doc or a render run that skips it.
const read = (path: string): string => readFileSync(repoRoot + path, "utf8");

const optionEntry = (text: string): string => {
	const from = text.indexOf("**Option**:");
	const rest = from === -1 ? "" : text.slice(from);
	const end = rest.indexOf("\n\n");
	return end === -1 ? rest : rest.slice(0, end);
};

const flagRows = (text: string): string =>
	text
		.split("\n")
		.filter((line) => line.startsWith("| `--"))
		.join("\n");

// The option of each `[option, context name]` pair.
const renderOptions = (text: string): string[] =>
	[...text.matchAll(/\["([a-z-]+)", "[a-z-]+"\]/g)].map(
		(match) => match[1] ?? "",
	);

const places: readonly {
	file: string;
	has: (option: string) => boolean;
	where: string;
}[] = [
	{
		file: "apps/app/docs/agents/context-create.md",
		has: (option) =>
			flagRows(read("apps/app/docs/agents/context-create.md")).includes(
				`| \`--${option}\``,
			),
		where: "the options table",
	},
	{
		file: "apps/app/CONTEXT.md",
		has: (option) =>
			optionEntry(read("apps/app/CONTEXT.md")).includes(`\`${option}\``),
		where: "the **Option** entry",
	},
	{
		file: "test/render/render-and-test.ts",
		has: (option) =>
			renderOptions(read("test/render/render-and-test.ts")).includes(option),
		where: "its `[option, context name]` pairs",
	},
];

describe("model-create options named in the docs", () => {
	it("reads the options", () => {
		expect(modelOptions.length).toBeGreaterThan(3);
	});

	it("names every option in the docs and the render test", () => {
		expect(
			places.flatMap(({ file, has, where }) =>
				modelOptions
					.filter((option) => !has(option))
					.map(
						(option) =>
							`${file}: option \`${option}\` is not in ${where}. docs/agents/template.md lists where a new option is named by hand.`,
					),
			),
		).toEqual([]);
	});

	it("reads the options of the render pairs", () => {
		expect(renderOptions('["cache", "basket"],\n["seed", "refund"]')).toEqual([
			"cache",
			"seed",
		]);
	});
});
