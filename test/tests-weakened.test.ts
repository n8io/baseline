import { describe, expect, it } from "vitest";
import { testsWeakenedCheck } from "../scripts/tests-weakened-check.ts";
import { testsWeakenedConfigIsChanged } from "../scripts/tests-weakened-config-is-changed.ts";
import { testsWeakenedConfigPattern } from "../scripts/tests-weakened-config-pattern.ts";
import { testsWeakenedExpectsCount } from "../scripts/tests-weakened-expects-count.ts";
import { testsWeakenedRemovedSection } from "../scripts/tests-weakened-removed-section.ts";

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

	it("fails a deleted or moved test file and a file with fewer expects", () => {
		expect(
			testsWeakenedCheck({ body: "", files: [gone, fewer, same] }),
		).toEqual([
			"a.test.ts: test file deleted or moved out of the test pattern",
			"b.test.ts: expect( calls went from 3 to 2",
		]);
	});

	it("excuses only the files the section names", () => {
		const body = "## Removed tests\n\n- a.test.ts: covered by d.test.ts\n";
		expect(testsWeakenedCheck({ body, files: [gone, fewer] })).toEqual([
			"b.test.ts: expect( calls went from 3 to 2",
		]);
	});

	it("does not accept an empty or comment-only section", () => {
		const files = [gone];
		expect(
			testsWeakenedCheck({ body: "## Removed tests\n\n## Next\nx", files }),
		).toHaveLength(1);
		expect(
			testsWeakenedCheck({
				body: "## Removed tests\n<!-- a.test.ts -->\n",
				files,
			}),
		).toHaveLength(1);
	});

	it("ignores a heading hidden in a comment or a code fence", () => {
		expect(
			testsWeakenedRemovedSection("<!--\n## Removed tests\nwhy\n-->"),
		).toBe("");
		expect(testsWeakenedRemovedSection("```\n## Removed tests\nwhy\n```")).toBe(
			"",
		);
	});

	it("flags a Vitest config whose include or exclude globs changed", () => {
		const base = 'export default { test: { include: ["a/**"], exclude: [] } };';
		expect(
			testsWeakenedConfigIsChanged({
				base,
				head: base.replace("exclude: []", 'exclude: ["a/**"]'),
			}),
		).toBe(true);
		expect(testsWeakenedConfigIsChanged({ base, head: base })).toBe(false);
		expect(
			testsWeakenedCheck({
				body: "",
				configs: ["vitest.config.ts"],
				files: [],
			}),
		).toEqual(["vitest.config.ts: include or exclude globs changed"]);
		expect(
			testsWeakenedCheck({
				body: "## Removed tests\nvitest.config.ts: split in two",
				configs: ["vitest.config.ts"],
				files: [],
			}),
		).toEqual([]);
		expect(testsWeakenedConfigPattern.test("apps/app/vitest.config.ts")).toBe(
			true,
		);
	});
});

describe("tests-weakened excuse", () => {
	it("needs the whole path, not a piece of a longer one", () => {
		const files = [
			{ baseExpects: 1, headExpects: undefined, path: "a.test.ts" },
		];
		expect(
			testsWeakenedCheck({
				body: "## Removed tests\nsrc/data/a.test.ts: gone",
				files,
			}),
		).toHaveLength(1);
	});
});
