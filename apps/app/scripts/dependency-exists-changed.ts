// Template script: part of the agent workflow every Project starts with.
// The dependencies each changed package.json gains against a base ref.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
	type DependencyExistsAdded,
	dependencyExistsAdded,
} from "./dependency-exists-added.ts";

const git = (args: string[]): string =>
	execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });

const baseRead = (
	base: string,
	path: string,
): Record<string, unknown> | null => {
	try {
		return JSON.parse(git(["show", `${base}:${path}`]));
	} catch {
		// The manifest is new on this branch.
		return null;
	}
};

export const dependencyExistsChanged = (
	base: string,
): (DependencyExistsAdded & { path: string })[] =>
	git([
		"diff",
		"--name-only",
		"--no-renames",
		"--diff-filter=AM",
		`${base}...HEAD`,
	])
		.split("\n")
		.filter((path) => path === "package.json" || path.endsWith("/package.json"))
		.flatMap((path) =>
			dependencyExistsAdded({
				base: baseRead(base, path),
				head: JSON.parse(readFileSync(path, "utf8")),
			}).map((added) => ({ ...added, path })),
		);
