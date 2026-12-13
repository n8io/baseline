import { readdirSync } from "node:fs";
import path from "node:path";
import { repoRoot } from "./repo-root.ts";

// Every file under a folder of the repository, by its path from the repository root with `/` separators.
export const repoFilesIn = (folder: string): string[] =>
	readdirSync(path.join(repoRoot, folder), {
		recursive: true,
		withFileTypes: true,
	})
		.filter((entry) => entry.isFile())
		.map((entry) =>
			path
				.relative(repoRoot, path.join(entry.parentPath, entry.name))
				.split(path.sep)
				.join("/"),
		);
