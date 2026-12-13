// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Fails when a pull request body (--body) has no non-empty `## Evidence` section with a code block.
// CI runs it from the base commit, so a pull request cannot edit the check it is judged by.
// Usage: node scripts/pr-evidence-run.ts --body "$(gh pr view --json body -q .body)"
// Exit code 0: evidence present, 1: missing.
import { argsParse } from "../apps/app/scripts/args.ts";
import { prEvidenceCheck } from "./pr-evidence-check.ts";

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: { body: { default: "", type: "string" } },
		usage: "Usage: node scripts/pr-evidence-run.ts --body <pull request body>",
	});
	if (args !== undefined) {
		const problems = prEvidenceCheck(args.values.body);
		for (const problem of problems) console.log(`fail: ${problem}`);
		process.exitCode = problems.length > 0 ? 1 : 0;
	}
}
