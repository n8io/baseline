import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { architectureRules } from "../apps/app/architecture-test-rules.ts";
import { repoRoot } from "./repo-root.ts";

// docs/agents/template.md: a new architecture rule is stated, with its number, in the Template's
// AGENTS.md or a page under docs/agents. This keeps the two in step: a rule of
// architecture-test-rules.ts that no doc names, and an id a doc names that is neither one of those
// rules nor a lint rule. The lint rules are the ids in the "Rules Biome checks" section of tests.md.
const docFiles = [
	"apps/app/AGENTS.md",
	...readdirSync(`${repoRoot}apps/app/docs/agents`)
		.filter((name) => name.endsWith(".md"))
		.map((name) => `apps/app/docs/agents/${name}`),
];

// Every id in a text, with a range such as "A11 to A14" counted for the ids inside it.
const idsRead = (text: string): Set<string> =>
	new Set(
		[...text.matchAll(/\bA(\d+)(?:\s+(?:to|-|–)\s+A(\d+))?\b/g)].flatMap(
			([, from = "0", to = from]) =>
				Array.from(
					{ length: Number(to) - Number(from) + 1 },
					(_, index) => `A${Number(from) + index}`,
				),
		),
	);

const sectionOf = (text: string, heading: string): string => {
	const from = text.indexOf(`\n## ${heading}`);
	const rest = from === -1 ? "" : text.slice(from + 1);
	const end = rest.indexOf("\n## ", 1);
	return end === -1 ? rest : rest.slice(0, end);
};

const named = idsRead(
	docFiles.map((file) => readFileSync(repoRoot + file, "utf8")).join("\n"),
);
const lintRules = idsRead(
	sectionOf(
		readFileSync(`${repoRoot}apps/app/docs/agents/tests.md`, "utf8"),
		"Rules Biome checks",
	),
);

describe("architecture rule ids named in the docs", () => {
	it("reads a range of ids", () => {
		expect([...idsRead("A11 to A13 and A22")]).toEqual([
			"A11",
			"A12",
			"A13",
			"A22",
		]);
	});

	it("names every architecture rule in AGENTS.md or a page of docs/agents", () => {
		expect(
			Object.keys(architectureRules)
				.filter((id) => !named.has(id))
				.map(
					(id) =>
						`${id} is a rule of architecture-test-rules.ts that apps/app/AGENTS.md and apps/app/docs/agents name nowhere. State it, with its number, in the page it belongs to.`,
				),
		).toEqual([]);
	});

	it("names no rule that does not exist", () => {
		expect(
			[...named]
				.filter((id) => !(id in architectureRules) && !lintRules.has(id))
				.map(
					(id) =>
						`${id} is named in the docs but is neither a rule of architecture-test-rules.ts nor a lint rule listed under "Rules Biome checks" in apps/app/docs/agents/tests.md. Fix the number.`,
				),
		).toEqual([]);
	});
});
