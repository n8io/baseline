// The test files a Template upgrade leaves with fewer `expect(` calls, or deletes, that
// tests-weakened will flag in the upgrade's pull request: read from what the merge staged.
import { gitRun } from "./process-run.ts";
import { testsWeakenedExpectsCount } from "./tests-weakened-expects-count.ts";
import { testsWeakenedFilePattern } from "./tests-weakened-file-pattern.ts";

export type TemplateUpgradeWeakened = {
	from: number;
	path: string;
	// Undefined when the upgrade deletes the file.
	to: number | undefined;
};

const show = (directory: string, ref: string): string => {
	try {
		return gitRun(directory, ["show", ref]);
	} catch {
		return "";
	}
};

export const templateUpgradeWeakened = (
	directory: string,
): TemplateUpgradeWeakened[] =>
	gitRun(directory, ["diff", "--cached", "--name-status", "HEAD"])
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => line.split("\t"))
		.flatMap(([status = "", path = ""]) => {
			if (status === "A" || !testsWeakenedFilePattern.test(path)) return [];
			const from = testsWeakenedExpectsCount(show(directory, `HEAD:${path}`));
			const to =
				status === "D"
					? undefined
					: testsWeakenedExpectsCount(show(directory, `:${path}`));
			return to === undefined || to < from ? [{ from, path, to }] : [];
		});
