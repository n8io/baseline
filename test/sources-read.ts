import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { repoRoot } from "./repo-root.ts";

type SourceFile = { path: string; source: string };

type SourcesFilter = {
	// Kept when its repo-relative path matches; default: any `.ts` or `.tsx` file.
	include?: RegExp;
	// Dropped when its repo-relative path matches. Declaration files and `node_modules` and `dist` folders always are.
	exclude?: RegExp;
};

// Every source file under each root, by repo-relative path with `/` separators, with its text.
// Lists files under a root without descending into node_modules or dist: a recursive readdir of the
// whole repository lists about 230,000 entries, almost all of them installed packages.
const filesUnder = (relative: string): string[] =>
	readdirSync(path.join(repoRoot, relative), { withFileTypes: true }).flatMap(
		(entry) => {
			const name = `${relative}/${entry.name}`;
			if (entry.isDirectory()) {
				return entry.name === "node_modules" || entry.name === "dist"
					? []
					: filesUnder(name);
			}
			return [name];
		},
	);

export const sourcesRead = (
	roots: readonly string[],
	{ exclude, include = /\.tsx?$/ }: SourcesFilter = {},
): SourceFile[] =>
	roots.flatMap((root) =>
		filesUnder(root)
			.filter(
				(name) =>
					include.test(name) &&
					!(exclude?.test(name) ?? false) &&
					!name.endsWith(".d.ts"),
			)
			.map((name) => ({
				path: name,
				source: readFileSync(path.join(repoRoot, name), "utf8"),
			})),
	);
