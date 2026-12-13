// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Compares test files at the base and the head of a pull request and fails when one was deleted or lost
// `expect(` calls, or a Vitest config changed what it includes, unless the pull request body (--body) names that
// file under `## Removed tests`. Run it from the base branch's copy, so a pull request cannot relax its own check.
// Usage: node scripts/tests-weakened-run.ts [--base origin/main]. Needs git history only, no network.
// Exit code 0: nothing weakened, 1: a test was removed or weakened without the section.
import { execFileSync } from "node:child_process";
import { argsParse } from "../apps/app/scripts/args.ts";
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

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: {
			base: { default: "origin/main", type: "string" },
			body: { default: "", type: "string" },
		},
		usage:
			"Usage: node scripts/tests-weakened-run.ts [--base <ref>] [--body <pull request body>]",
	});
	if (args !== undefined) {
		const { base, body } = args.values;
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
		const problems = testsWeakenedCheck({
			body,
			configs,
			files,
		});
		for (const problem of problems) console.log(`fail: ${problem}`);
		if (problems.length > 0) {
			console.log(
				"Name each file (its path) under a `## Removed tests` heading in the pull request body, with the reason.",
			);
		}
		process.exitCode = problems.length > 0 ? 1 : 0;
	}
}
