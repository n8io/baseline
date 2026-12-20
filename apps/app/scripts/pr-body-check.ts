// Template script: part of the agent workflow every Project starts with.
// Runs the pull request body check CI runs (`tests-weakened`: a removed or thinned test is named under
// `## Removed tests`) on a body file, so a body fails before the pull request opens, not after the push.
// Usage: pnpm pr-body-check --body-file body.md [--base origin/main]
// Exit code 0: the body passes, 1: it does not.
import { readFileSync } from "node:fs";
import { argsParse } from "./args.ts";
import { testsWeakenedProblemsRead } from "./tests-weakened-problems-read.ts";

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: {
			base: { default: "origin/main", type: "string" },
			"body-file": { default: "", type: "string" },
		},
		usage:
			"Usage: pnpm pr-body-check --body-file <path> [--base <ref>]\n\n  Runs the pull request body checks CI runs on that file.",
	});
	if (args !== undefined) {
		const bodyFile = args.values["body-file"];
		if (bodyFile === "") {
			console.log("fail: pass --body-file <path>");
			process.exitCode = 1;
		} else {
			const problems = testsWeakenedProblemsRead({
				base: args.values.base,
				body: readFileSync(bodyFile, "utf8"),
			});
			for (const problem of problems) console.log(`fail: ${problem}`);
			if (problems.length > 0) {
				console.log(
					"Name each file (its path) under a `## Removed tests` heading in the body, with the reason.",
				);
			}
			process.exitCode = problems.length > 0 ? 1 : 0;
		}
	}
}
