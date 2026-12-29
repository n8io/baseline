// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Prints a pull request body for the branch with every section CI will ask for, to start from.
// Usage: pnpm pr-body-draft [--base origin/main] [--title <title>] > body.md
import { argsParse } from "../apps/app/scripts/args.ts";
import { testsWeakenedProblemsRead } from "../apps/app/scripts/tests-weakened-problems-read.ts";
import { prBodyDraft } from "./pr-body-draft.ts";
import { prSizeFilesRead } from "./pr-size-files-read.ts";

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: {
			base: { default: "origin/main", type: "string" },
			title: { default: "", type: "string" },
		},
		usage:
			"Usage: pnpm pr-body-draft [--base <ref>] [--title <title>]\n\n  Prints a pull request body with every section CI will ask for.",
	});
	if (args !== undefined) {
		const { base, title } = args.values;
		process.stdout.write(
			prBodyDraft({
				paths: prSizeFilesRead(base).map((file) => file.path),
				title,
				weakened: testsWeakenedProblemsRead({ base, body: "" }),
			}),
		);
	}
}
