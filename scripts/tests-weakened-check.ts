// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Decides whether a diff weakened the tests: a test file deleted, or fewer `expect(` calls in one that stays.
// A `## Removed tests` section in the pull request body, with the reason under it, excuses the change.

import { testsWeakenedHasRemovedSection } from "./tests-weakened-has-removed-section.ts";

export type TestsWeakenedFile = {
	// Undefined when the file is gone at head.
	headExpects: number | undefined;
	// The path at head, or at base when the file was deleted.
	path: string;
};

export type TestsWeakenedInput = {
	body: string;
	files: Array<TestsWeakenedFile & { baseExpects: number }>;
};

export const testsWeakenedCheck = ({
	body,
	files,
}: TestsWeakenedInput): string[] =>
	testsWeakenedHasRemovedSection(body)
		? []
		: files.flatMap(({ baseExpects, headExpects, path }) =>
				headExpects === undefined
					? [`${path}: test file deleted`]
					: headExpects < baseExpects
						? [
								`${path}: expect( calls went from ${baseExpects} to ${headExpects}`,
							]
						: [],
			);
