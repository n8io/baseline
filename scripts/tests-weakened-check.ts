// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Decides whether a diff weakened the tests: a test file deleted or moved out of the test pattern, fewer
// `expect(` calls in one that stays, or a Vitest config whose `include`/`exclude` globs changed.
// A `## Removed tests` section in the pull request body excuses only the files it names, with the reason.

import { testsWeakenedRemovedSection } from "./tests-weakened-removed-section.ts";

export type TestsWeakenedFile = {
	// Undefined when the file is gone at head, or moved to a path the test pattern no longer matches.
	headExpects: number | undefined;
	// The path at head, or at base when the file was deleted.
	path: string;
};

export type TestsWeakenedInput = {
	body: string;
	// Vitest configs whose include or exclude globs changed.
	configs?: string[];
	files: Array<TestsWeakenedFile & { baseExpects: number }>;
};

export const testsWeakenedCheck = ({
	body,
	configs = [],
	files,
}: TestsWeakenedInput): string[] => {
	// A file is named by its whole path as a word of the section, never as part of a longer path.
	const named = new Set(
		testsWeakenedRemovedSection(body).split(/[\s`"',():]+/),
	);
	return [
		...files.flatMap(({ baseExpects, headExpects, path }) =>
			headExpects === undefined
				? [`${path}: test file deleted or moved out of the test pattern`]
				: headExpects < baseExpects
					? [
							`${path}: expect( calls went from ${baseExpects} to ${headExpects}`,
						]
					: [],
		),
		...configs.map((path) => `${path}: include or exclude globs changed`),
	].filter((problem) => !named.has(problem.split(": ")[0] ?? ""));
};
