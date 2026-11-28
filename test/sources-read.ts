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
export const sourcesRead = (
	roots: readonly string[],
	{ exclude, include = /\.tsx?$/ }: SourcesFilter = {},
): SourceFile[] =>
	roots.flatMap((root) =>
		readdirSync(path.join(repoRoot, root), { recursive: true })
			.map((name) => `${root}/${String(name).split(path.sep).join("/")}`)
			.filter(
				(name) =>
					include.test(name) &&
					!(exclude?.test(name) ?? false) &&
					!name.endsWith(".d.ts") &&
					!/(^|\/)(node_modules|dist)\//.test(name),
			)
			.map((name) => ({
				path: name,
				source: readFileSync(path.join(repoRoot, name), "utf8"),
			})),
	);
