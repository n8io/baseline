import { describe, expect, it } from "vitest";
import { testsWeakenedCheck } from "../scripts/tests-weakened-check.ts";
import { testsWeakenedExpectsCount } from "../scripts/tests-weakened-expects-count.ts";
import { testsWeakenedHasRemovedSection } from "../scripts/tests-weakened-has-removed-section.ts";

const gone = { baseExpects: 3, headExpects: undefined, path: "a.test.ts" };
const fewer = { baseExpects: 3, headExpects: 2, path: "b.test.ts" };
const same = { baseExpects: 3, headExpects: 3, path: "c.test.ts" };

describe("tests-weakened", () => {
	it("counts expect( calls, soft and poll forms included", () => {
		expect(
			testsWeakenedExpectsCount(
				"expect(a).toBe(1); expect.soft(b).ok(); expect.poll(c)",
			),
		).toBe(3);
	});

	it("fails a deleted test file and a file with fewer expects", () => {
		expect(
			testsWeakenedCheck({ body: "", files: [gone, fewer, same] }),
		).toEqual([
			"a.test.ts: test file deleted",
			"b.test.ts: expect( calls went from 3 to 2",
		]);
	});

	it("passes when the body names the removal with a reason", () => {
		const body = "## Removed tests\n\n- a.test.ts: covered by d.test.ts\n";
		expect(testsWeakenedCheck({ body, files: [gone, fewer] })).toEqual([]);
	});

	it("does not accept an empty or comment-only section", () => {
		expect(
			testsWeakenedHasRemovedSection("## Removed tests\n\n## Next\nx"),
		).toBe(false);
		expect(
			testsWeakenedHasRemovedSection("## Removed tests\n<!-- why -->\n"),
		).toBe(false);
	});
});

describe("tests-weakened section", () => {
	it("ignores a heading hidden in a comment or a code fence", () => {
		expect(
			testsWeakenedHasRemovedSection("<!--\n## Removed tests\nwhy\n-->"),
		).toBe(false);
		expect(
			testsWeakenedHasRemovedSection("```\n## Removed tests\nwhy\n```"),
		).toBe(false);
	});
});
