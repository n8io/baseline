// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The problems `tests-weakened` finds in the diff from a base ref to HEAD, given the pull request body: a deleted or
// thinned test file, or a Vitest config whose globs changed, that the body's `## Removed tests` does not name.
// CI (tests-weakened-run.ts) and the pre-PR body check share it.
import { execFileSync } from "node:child_process";
import { testsWeakenedCheck } from "./tests-weakened-check.ts";
import { testsWeakenedConfigIsChanged } from "./tests-weakened-config-is-changed.ts";
import { testsWeakenedConfigPattern } from "./tests-weakened-config-pattern.ts";
import { testsWeakenedExpectsCount } from "./tests-weakened-expects-count.ts";
import { testsWeakenedFilePattern } from "./tests-weakened-file-pattern.ts";

const git = (args: string[]): string =>
	execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
const show = (ref: string, path: string): string => {
	try {
		return git(["show", `${ref}:${path}`]);
	} catch {
		return "";
	}
};

export const testsWeakenedProblemsRead = ({
	base,
	body,
}: {
	base: string;
	body: string;
}): string[] => {
	const changes = git(["diff", "--name-status", "-M", `${base}...HEAD`])
		.split("\n")
		.filter(Boolean)
		.map((line) => line.split("\t"))
		// Added files cannot weaken anything.
		.filter(([status]) => status !== "A")
		.map(([status = "", from = "", to = from]) => ({
			basePath: from,
			headPath: status === "D" ? undefined : to,
			path: to,
		}));
	const files = changes
		.filter(({ basePath }) => testsWeakenedFilePattern.test(basePath))
		.map(({ basePath, headPath, path }) => {
			// A rename out of the test pattern is a deletion, named by the path it had.
			const moved =
				headPath === undefined || !testsWeakenedFilePattern.test(headPath);
			return {
				baseExpects: testsWeakenedExpectsCount(show(base, basePath)),
				headExpects: moved
					? undefined
					: testsWeakenedExpectsCount(show("HEAD", path)),
				path: moved ? basePath : path,
			};
		});
	const configs = changes
		.filter(({ basePath }) => testsWeakenedConfigPattern.test(basePath))
		.filter(({ basePath, headPath }) =>
			testsWeakenedConfigIsChanged({
				base: show(base, basePath),
				head: headPath === undefined ? "" : show("HEAD", headPath),
			}),
		)
		.map(({ path }) => path);
	return testsWeakenedCheck({
		body,
		configs,
		files,
	});
};
