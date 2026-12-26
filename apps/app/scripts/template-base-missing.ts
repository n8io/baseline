// Template script: part of the agent workflow every Project starts with.
// Four checks compare a branch with main: api-check, glossary-check, pr-size and tests-weakened. The pull request that
// moves an existing app onto the Template has nothing to compare with: main is still the old app, so every line is new
// and every old test is gone. They skip that one pull request. `.template.json` anywhere in main's history ends it for
// good, so deleting the file later does not bring the skip back.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

// No dependencies on purpose: pr-size and tests-weakened run before any `pnpm install`.
const gitRead = (directory: string, args: string[]): string | null => {
	try {
		return execFileSync("git", args, {
			cwd: directory,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return null;
	}
};

/** Why a check has no Template version on `base` to compare `directory` with, or null when it has one and must run. */
export const templateBaseMissing = ({
	base,
	directory,
}: {
	base: string;
	directory: string;
}): string | null => {
	if (!existsSync(join(directory, ".template.json"))) return null;
	if (gitRead(directory, ["remote"]) === "") {
		return "this repository has no remote yet, so there is no main to compare with";
	}
	// Null when git cannot read the base: the check then runs and says so itself.
	const added = gitRead(directory, [
		"log",
		"--format=%H",
		"-1",
		base,
		"--",
		".template.json",
	]);
	return added === ""
		? `${base} was never made from the Template, so this pull request, the first, has nothing to compare with`
		: null;
};
