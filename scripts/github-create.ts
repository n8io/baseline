// Creates the GitHub repository for a render and sets it up: ruleset, merge settings, Dependabot, one CI run.
import { processRun } from "../apps/app/scripts/process-run.ts";
import { ciDispatch } from "./ci-dispatch.ts";
import { mergeSettingsCall } from "./merge-settings-call.ts";
import { repositoryFromRemote } from "./repository-from-remote.ts";
import { rulesetReconcile } from "./ruleset-reconcile.ts";
import { securityUpdatesCalls } from "./security-updates-calls.ts";

const originRead = (directory: string): string | null => {
	try {
		return repositoryFromRemote(
			processRun({
				command: "git",
				args: ["remote", "get-url", "origin"],
				options: { cwd: directory },
			}),
		);
	} catch {
		return null;
	}
};

// Creates the repository, or, when the render already has an origin (--github-only in a clone),
// uses that one. Then the ruleset (created, or updated to match), the merge settings, Dependabot,
// and one CI run on main.
export const githubCreate = async ({
	description,
	directory,
	owner,
	name,
}: {
	description: string;
	directory: string;
	name: string;
	owner: string | null;
}): Promise<void> => {
	let repository = originRead(directory);
	if (repository === null) {
		const login =
			owner ??
			processRun({
				command: "gh",
				args: ["api", "user", "--jq", ".login"],
			}).trim();
		repository = `${login}/${name}`;
		processRun({
			command: "gh",
			args: [
				"repo",
				"create",
				repository,
				"--private",
				"--description",
				description,
				"--source",
				directory,
				"--remote",
				"origin",
				"--push",
			],
			options: { inherit: true },
		});
	} else {
		console.log(`Using ${repository}, the render's origin`);
	}
	console.log(
		rulesetReconcile({
			gh: (args, input) =>
				processRun({
					command: "gh",
					args,
					options: input === undefined ? {} : { input },
				}),
			repository,
		}),
	);
	processRun({ command: "gh", args: mergeSettingsCall(repository) });
	for (const args of securityUpdatesCalls(repository))
		processRun({ command: "gh", args });
	console.log(`Set up ${new URL(repository, "https://github.com/").href}`);
	console.log(await ciDispatch({ repository }));
};
