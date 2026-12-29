// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Compares test files at the base and the head of a pull request and fails when one was deleted or lost
// `expect(` calls, or a Vitest config changed what it includes, unless the pull request body (--body) names that
// file under `## Removed tests`. Run it from the base branch's copy, so a pull request cannot relax its own check.
// Usage: node scripts/tests-weakened-run.ts [--base origin/main]. Needs git history only, no network.
// Exit code 0: nothing weakened, 1: a test was removed or weakened without the section.
import { argsParse } from "../apps/app/scripts/args.ts";

import { testsWeakenedProblemsRead } from "../apps/app/scripts/tests-weakened-problems-read.ts";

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
		const problems = testsWeakenedProblemsRead({ base, body });
		for (const problem of problems) console.log(`fail: ${problem}`);
		if (problems.length > 0) {
			console.log(
				"Name each file (its path) under a `## Removed tests` heading in the pull request body, with the reason.",
			);
		}
		process.exitCode = problems.length > 0 ? 1 : 0;
	}
}
