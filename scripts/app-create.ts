// pnpm app-create: makes a new Project from the latest app@ release, with no bounded context yet.
// Renders apps/app, writes the Project's answers, installs and commits, then creates the private
// GitHub repository, the CI ruleset, squash-only merging and Dependabot security updates, and runs CI once on main.
// --no-github stops after the commit; --github-only does the GitHub half inside an existing render.
// Flags skip the questions: --name --description [--owner]. docs/agents/project-create.md.
// --without a,b removes those Pieces (apps/app/scripts/pieces-names.ts) from the new Project right after its first commit.
import { appCreateRun } from "./app-create-run.ts";

if (import.meta.main) {
	try {
		await appCreateRun();
	} catch (error) {
		console.error(
			`app-create: ${error instanceof Error ? error.message : String(error)}`,
		);
		process.exitCode = 1;
	}
}
