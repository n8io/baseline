// Template script: part of the agent workflow every Project starts with.
// Compares test files at the base and the head of a pull request and fails when one was deleted or lost
// `expect(` calls, or a Vitest config changed what it includes, unless the pull request body (--body) names that
// file under `## Removed tests`. Run it from the base branch's copy, so a pull request cannot relax its own check.
// Usage: node scripts/tests-weakened-run.ts [--base origin/main] (`pnpm pr-body-check --body-file <path>` checks a body file before the pull request opens). Needs git history only, no network.
// Exit code 0: nothing weakened, 1: a test was removed or weakened without the section.
import { readFileSync } from "node:fs";
import { argsParse } from "./args.ts";
import { templateBaseMissing } from "./template-base-missing.ts";
import { testsWeakenedProblemsRead } from "./tests-weakened-problems-read.ts";

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: {
			base: { default: "origin/main", type: "string" },
			body: { default: "", type: "string" },
			"body-file": { default: "", type: "string" },
		},
		usage:
			"Usage: node scripts/tests-weakened-run.ts [--base <ref>] [--body <pull request body> | --body-file <path>]",
	});
	if (args !== undefined) {
		const { base } = args.values;
		const bodyFile = args.values["body-file"];
		const body =
			bodyFile === "" ? args.values.body : readFileSync(bodyFile, "utf8");
		const missing = templateBaseMissing({ base, directory: "." });
		if (missing !== null) console.log(`ok: skipped: ${missing}`);
		const problems =
			missing === null ? testsWeakenedProblemsRead({ base, body }) : [];
		for (const problem of problems) console.log(`fail: ${problem}`);
		if (problems.length > 0) {
			console.log(
				"Name each file (its path) under a `## Removed tests` heading in the pull request body, with the reason.",
			);
		}
		process.exitCode = problems.length > 0 ? 1 : 0;
	}
}
