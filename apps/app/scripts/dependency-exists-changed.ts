// Template script: part of the agent workflow every Project starts with.
// The dependencies each changed package.json gains against a base ref.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	type DependencyExistsAdded,
	dependencyExistsAdded,
} from "./dependency-exists-added.ts";
import { gitRun } from "./process-run.ts";

const baseRead = ({
	base,
	directory,
	path,
}: {
	base: string;
	directory: string;
	path: string;
}): Record<string, unknown> | null => {
	try {
		return JSON.parse(gitRun(directory, ["show", `${base}:${path}`]));
	} catch {
		// The manifest is new on this branch.
		return null;
	}
};

export const dependencyExistsChanged = (
	base: string,
	directory = ".",
): (DependencyExistsAdded & { path: string })[] =>
	gitRun(directory, [
		"diff",
		"-z",
		"--name-only",
		"--no-renames",
		"--diff-filter=AM",
		`${base}...HEAD`,
	])
		.split("\0")
		.filter((path) => path === "package.json" || path.endsWith("/package.json"))
		.flatMap((path) =>
			dependencyExistsAdded({
				base: baseRead({ base, directory, path }),
				head: JSON.parse(readFileSync(join(directory, path), "utf8")),
			}).map((added) => ({ ...added, path })),
		);
