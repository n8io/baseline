// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// For a pull request titled 🐛 or 🚑 (--title), fails unless its first commit changes test files only and no later
// commit changes those files, unless the body (--body) names the path under `## Failing test changed` with a reason.
// CI runs it from the base branch's copy, so a pull request cannot relax the check on itself.
// Usage: node scripts/pr-fix-test-run.ts [--base origin/main] [--head HEAD] --title=<title> --body=<body>
// Exit code 0: nothing to fix or the rule holds, 1: it does not.
import { prArgsRead } from "./pr-args-read.ts";
import { prFixTestCheck } from "./pr-fix-test-check.ts";
import { prFixTestCommitsRead } from "./pr-fix-test-commits-read.ts";
import { prFixTestTitleIsFix } from "./pr-fix-test-title-is-fix.ts";

if (import.meta.main) {
	const args = prArgsRead({
		args: process.argv.slice(2),
		usage:
			"Usage: node scripts/pr-fix-test-run.ts [--base <ref>] [--head <ref>] --title=<title> --body=<body>",
	});
	if (args !== undefined) {
		const { base, body, head, title } = args;
		if (!prFixTestTitleIsFix(title)) {
			console.log("ok: not a bug fix (the title does not start with 🐛 or 🚑)");
		} else {
			const commits = prFixTestCommitsRead({ base, head });
			const problems = prFixTestCheck({ body, commits, title });
			for (const problem of problems) console.log(`fail: ${problem}`);
			if (problems.length === 0) {
				console.log(
					`ok: a bug fix with ${commits.length} commits; its failing test comes first`,
				);
			}
			process.exitCode = problems.length > 0 ? 1 : 0;
		}
	}
}
