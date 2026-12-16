// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Computes a pull request's risk tier from its changed paths and fails when the body (--body) names a lower tier, or
// names High without `## Why this is safe`. CI runs it from the base branch's copy, so a pull request cannot relax
// the check on itself. Usage: node scripts/pr-tier-run.ts [--base origin/main] --body <pull request body>
// Exit code 0: the body matches the tier, 1: it does not.
import { prArgsRead } from "./pr-args-read.ts";
import { prTierCheck } from "./pr-tier-check.ts";
import { prTierOf } from "./pr-tier-of.ts";
import { prTierPathsRead } from "./pr-tier-paths-read.ts";

if (import.meta.main) {
	const args = prArgsRead({
		args: process.argv.slice(2),
		usage:
			"Usage: node scripts/pr-tier-run.ts [--base <ref>] --body=<pull request body>",
	});
	if (args !== undefined) {
		const paths = prTierPathsRead(args.base);
		console.log(
			`risk tier: ${prTierOf(paths)} (${paths.length} changed files)`,
		);
		const problems = prTierCheck({ body: args.body, paths });
		for (const problem of problems) console.log(`fail: ${problem}`);
		process.exitCode = problems.length > 0 ? 1 : 0;
	}
}
