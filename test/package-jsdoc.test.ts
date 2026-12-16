import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./repo-root.ts";
import { sourcesRead } from "./sources-read.ts";

// docs/agents/packages.md, "Doc comments": every exported function and type of a Package has a
// `/** */` JSDoc, because it ships in the `.d.ts` and an editor shows it to the caller; a `//`
// comment does not ship. An export counts when a Package entry point (an `exports` entry of its
// package.json) exports it, directly or through the files it re-exports from.
type Declaration = { file: string; name: string };

const declarationPattern = (name: string): RegExp =>
	new RegExp(
		`^export\\s+(?:declare\\s+)?(?:async\\s+)?(?:abstract\\s+)?(?:const\\s+enum|function\\*?|const|class|type|interface|enum)\\s+${name}\\b`,
		"m",
	);

// `export { type A, b as c } from "./x.ts"`: each name as the source file calls it.
const reExportsOf = (source: string): Declaration[] =>
	[
		...source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*"([^"]+)"/g),
	].flatMap(([, names = "", file = ""]) =>
		names
			.split(",")
			.map(
				(part) =>
					part
						.trim()
						.replace(/^type\s+/, "")
						.split(/\s+as\s+/)[0],
			)
			.filter((name): name is string => name !== undefined && name !== "")
			.map((name) => ({ file, name })),
	);

const starReExportsOf = (source: string): string[] =>
	[...source.matchAll(/export\s+\*\s+from\s*"([^"]+)"/g)].map(
		([, file = ""]) => file,
	);

// Names declared with `export const|function|...` in a source.
const declaredNamesOf = (source: string): string[] =>
	[
		...source.matchAll(
			/^export\s+(?:declare\s+)?(?:async\s+)?(?:abstract\s+)?(?:const\s+enum|function\*?|const|class|type|interface|enum)\s+(\w+)/gm,
		),
	].map(([, name = ""]) => name);

// Whether the declaration of `name` has a `/** */` block right above it, allowing `//` lines
// (such as a `// mutable:` note) between the two.
const hasJsdoc = (source: string, name: string): boolean => {
	const found = declarationPattern(name).exec(source);
	if (found === null) {
		return true;
	}
	const above = source
		.slice(0, found.index)
		.replace(/(?:\n[ \t]*\/\/[^\n]*)+\s*$/, "")
		.trimEnd();
	if (!above.endsWith("*/")) {
		return false;
	}
	const start = above.lastIndexOf("/*");
	return start !== -1 && above.startsWith("/**", start);
};

const fileRead = (file: string): string | null =>
	existsSync(file) ? readFileSync(file, "utf8") : null;

// The declarations an entry file exports: its own, and those of the files it re-exports, followed
// to the file that declares them.
const exportsOf = (
	file: string,
	names: readonly string[] | null,
	seen: ReadonlySet<string> = new Set(),
): Declaration[] => {
	const source = fileRead(file);
	if (source === null || seen.has(`${file}:${names?.join(",") ?? "*"}`)) {
		return [];
	}
	const visited = new Set([...seen, `${file}:${names?.join(",") ?? "*"}`]);
	const own = declaredNamesOf(source)
		.filter((name) => names === null || names.includes(name))
		.map((name) => ({ file, name }));
	const through = [
		...reExportsOf(source)
			.filter(({ name }) => names === null || names.includes(name))
			.map(({ file: from, name }) =>
				exportsOf(path.resolve(path.dirname(file), from), [name], visited),
			),
		...starReExportsOf(source).map((from) =>
			exportsOf(path.resolve(path.dirname(file), from), names, visited),
		),
	].flat();
	return [...own, ...through];
};

// The files of a Package's `exports` map, as absolute paths.
const entriesOf = (pkg: string): string[] => {
	const manifest: { exports: Record<string, string> } = JSON.parse(
		readFileSync(
			new URL(`../packages/${pkg}/package.json`, import.meta.url),
			"utf8",
		),
	);
	return Object.values(manifest.exports).map((file) =>
		path.resolve(repoRoot, "packages", pkg, file),
	);
};

const packages = [
	...new Set(
		sourcesRead(["packages"], { include: /\/package\.json$/ }).map(
			(file) => file.path.split("/")[1] ?? "",
		),
	),
];

const exported = packages.flatMap((pkg) =>
	entriesOf(pkg).flatMap((entry) => exportsOf(entry, null)),
);

describe("Package exports carry JSDoc", () => {
	it("finds the exports of the Packages", () => {
		expect(exported.length).toBeGreaterThan(100);
	});

	it("puts a /** */ comment on every exported function and type", () => {
		const bare = exported
			.filter(({ file, name }) => !hasJsdoc(readFileSync(file, "utf8"), name))
			.map(
				({ file, name }) =>
					`${path.relative(repoRoot, file)}: ${name} has no /** */ JSDoc. Add one sentence above it that says what it is, in glossary terms (docs/agents/packages.md, "Doc comments").`,
			);
		expect([...new Set(bare)].sort()).toEqual([]);
	});

	it("tells a JSDoc from a plain comment", () => {
		expect(hasJsdoc("/** One. */\nexport const aOne = 1;", "aOne")).toBe(true);
		expect(
			hasJsdoc(
				"/** One. */\n// mutable: a test reads it back\nexport const aOne = 1;",
				"aOne",
			),
		).toBe(true);
		expect(
			hasJsdoc("/** A `b://` url. */\nexport const aOne = 1;", "aOne"),
		).toBe(true);
		expect(hasJsdoc("// One.\nexport const aOne = 1;", "aOne")).toBe(false);
		expect(hasJsdoc("/* One. */\nexport type AOne = 1;", "AOne")).toBe(false);
		expect(hasJsdoc("const x = 1;\nexport function aOne() {}", "aOne")).toBe(
			false,
		);
	});

	it("follows a re-export to the file that declares the name", () => {
		expect(reExportsOf('export { type A, b as c } from "./x.ts";')).toEqual([
			{ file: "./x.ts", name: "A" },
			{ file: "./x.ts", name: "b" },
		]);
	});
});
