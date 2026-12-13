import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// .github/ISSUE_TEMPLATE/task.yml: an agent's task states what is true after it ships, so the
// issue form asks for Goal, Context and Done when, and does not let a person leave them empty.
const form = readFileSync(
	new URL("../.github/ISSUE_TEMPLATE/task.yml", import.meta.url),
	"utf8",
);

const requiredLabels = (text: string): string[] =>
	text
		.split(/\n {2}- type: /)
		.slice(1)
		.filter((block) => /validations:\s*\n\s*required: true/.test(block))
		.flatMap((block) => /label: (.+)/.exec(block)?.slice(1, 2) ?? []);

describe("task issue form", () => {
	it("reads the required labels of a form", () => {
		expect(
			requiredLabels(
				"body:\n  - type: textarea\n    attributes:\n      label: A\n    validations:\n      required: true\n  - type: textarea\n    attributes:\n      label: B\n    validations:\n      required: false\n",
			),
		).toEqual(["A"]);
	});

	it("requires Goal, Context and Done when", () => {
		expect(requiredLabels(form)).toEqual(
			expect.arrayContaining(["Goal", "Context", "Done when"]),
		);
	});
});
