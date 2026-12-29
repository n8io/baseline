import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "./repo-root.ts";

// The text of a file under the repository's `.github/workflows`.
export const workflowRead = (file: string): string =>
	readFileSync(join(repoRoot, ".github/workflows", file), "utf8");

// The lines from `<key>:` to the next line indented the same or less, minus comment lines.
export const workflowBlockRead = (workflow: string, key: string): string => {
	const lines = workflow.split("\n");
	const start = lines.findIndex((line) => line.trim() === `${key}:`);
	if (start === -1) throw new Error(`No ${key}: in the workflow`);
	const indent = (lines[start] ?? "").search(/\S/);
	const end = lines.findIndex(
		(line, index) =>
			index > start && line.trim() !== "" && line.search(/\S/) <= indent,
	);

	return lines
		.slice(start, end === -1 ? undefined : end)
		.filter((line) => !line.trim().startsWith("#"))
		.join("\n");
};
