import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Package dependency direction, docs/agents/packages.md "Dependencies" and "Shared helpers": Packages
// form a DAG, what a Package's shipped source imports from another Package is declared as a runtime
// dependency (so a Project that installs it gets it), and `shared` has no runtime dependency.
type Manifest = Partial<
	Record<
		| "dependencies"
		| "devDependencies"
		| "optionalDependencies"
		| "peerDependencies",
		Record<string, string>
	>
> & { name: string };

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const scope = "@n8io/baseline-";

const packages = readdirSync(path.join(repoRoot, "packages"), {
	withFileTypes: true,
})
	.filter((entry) => entry.isDirectory())
	.map((entry) => ({
		dir: entry.name,
		manifest: JSON.parse(
			readFileSync(
				path.join(repoRoot, "packages", entry.name, "package.json"),
				"utf8",
			),
		) as Manifest,
	}));

const runtimeOf = (manifest: Manifest): string[] =>
	Object.keys({
		...manifest.dependencies,
		...manifest.optionalDependencies,
		...manifest.peerDependencies,
	});

// An edge for every Package another Package lists anywhere, dev dependencies included: turbo orders
// tasks by all of them, so a cycle through a dev dependency breaks the build just the same.
const graphOf = (list: readonly Manifest[]): Map<string, string[]> =>
	new Map(
		list.map((manifest) => [
			manifest.name,
			Object.keys({
				...manifest.dependencies,
				...manifest.devDependencies,
				...manifest.optionalDependencies,
				...manifest.peerDependencies,
			})
				.filter((name) => name.startsWith(scope))
				.sort(),
		]),
	);

// The first cycle found, as `a -> b -> a`, or undefined.
const cycleFind = (
	graph: ReadonlyMap<string, string[]>,
): string | undefined => {
	const done = new Set<string>();
	const visit = (
		name: string,
		trail: readonly string[],
	): string | undefined => {
		const at = trail.indexOf(name);
		if (at !== -1) return [...trail.slice(at), name].join(" -> ");
		if (done.has(name)) return undefined;
		for (const next of graph.get(name) ?? []) {
			const found = visit(next, [...trail, name]);
			if (found) return found;
		}
		done.add(name);

		return undefined;
	};
	for (const name of graph.keys()) {
		const found = visit(name, []);
		if (found) return found;
	}

	return undefined;
};

// Tests, contract tests, and `<package>-test-*` helpers may use dev dependencies (the same split as
// test/package-testing.test.ts).
const testOnlyIs = (p: string): boolean =>
	/\.test\.tsx?$|\.contract\.ts$|-global-setup\.ts$|(^|\/)[^/]*-test-[^/]*(\/|$)/.test(
		p,
	);

// Comments come out first, so a commented-out import is not one.
const commentsStrip = (source: string): string =>
	source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

// Statements that start a line, plus `import()`.
const specifiersOf = (raw: string): string[] => {
	const source = commentsStrip(raw);

	return [
		...source.matchAll(
			/^\s*(?:import\s*|(?:import|export)\b[^;'"]*?\bfrom\s*)["']([^"']+)["']/gm,
		),
		...source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']/g),
	].map(([, specifier = ""]) => specifier);
};

// `@n8io/baseline-cache/testing` is the Package `@n8io/baseline-cache`.
const packageOf = (specifier: string): string | undefined =>
	specifier.startsWith(scope)
		? specifier.split("/").slice(0, 2).join("/")
		: undefined;

const sourcesOf = (dir: string): string[] =>
	readdirSync(path.join(repoRoot, "packages", dir, "src"), {
		recursive: true,
	})
		.map(String)
		.filter((file) => file.endsWith(".ts") || file.endsWith(".tsx"))
		.map((file) => file.split(path.sep).join("/"))
		.filter((file) => !testOnlyIs(file))
		.sort();

const undeclaredOf = (list: typeof packages): string[] =>
	list.flatMap(({ dir, manifest }) => {
		const declared = new Set(runtimeOf(manifest));
		return sourcesOf(dir).flatMap((file) =>
			specifiersOf(
				readFileSync(path.join(repoRoot, "packages", dir, "src", file), "utf8"),
			).flatMap((specifier) => {
				const target = packageOf(specifier);
				return target !== undefined &&
					target !== manifest.name &&
					!declared.has(target)
					? [
							`packages/${dir}/src/${file} imports ${specifier}, but ${manifest.name} does not list ${target} in dependencies or peerDependencies: declare it there (a devDependency is for tests only)`,
						]
					: [];
			}),
		);
	});

describe("Package graph", () => {
	it("has a package.json for every folder in packages/", () => {
		expect(packages.length).toBeGreaterThan(0);
		expect(
			packages.filter(({ manifest }) => !manifest.name.startsWith(scope)),
		).toEqual([]);
	});

	it("has no dependency cycle between Packages", () => {
		const cycle = cycleFind(graphOf(packages.map(({ manifest }) => manifest)));
		expect(
			cycle,
			`Packages depend on each other in a cycle: ${cycle}. Move what both need into @n8io/baseline-shared, or copy the helper (docs/agents/packages.md "Shared helpers").`,
		).toBeUndefined();
	});

	it("finds a cycle when there is one", () => {
		const graph = new Map([
			["a", ["b"]],
			["b", ["c"]],
			["c", ["a"]],
		]);
		expect(cycleFind(graph)).toBe("a -> b -> c -> a");
		expect(
			cycleFind(
				new Map([
					["a", ["b"]],
					["b", []],
				]),
			),
		).toBeUndefined();
	});

	it("ignores imports inside comments", () => {
		const source = [
			'// import { a } from "@n8io/baseline-x";',
			'/* import { b } from "@n8io/baseline-y";',
			'import { c } from "@n8io/baseline-z"; */',
			'import { d } from "@n8io/baseline-w"; // note',
		].join("\n");
		expect(specifiersOf(source)).toEqual(["@n8io/baseline-w"]);
	});

	it("declares every Package a shipped source file imports", () => {
		expect(undeclaredOf(packages)).toEqual([]);
	});

	it("gives @n8io/baseline-shared no runtime dependency", () => {
		const shared = packages.find(
			({ manifest }) => manifest.name === `${scope}shared`,
		);
		expect(shared, "packages/shared").toBeDefined();
		const runtime = runtimeOf(shared?.manifest ?? { name: "" });
		expect(
			runtime,
			`@n8io/baseline-shared has no dependencies of its own (docs/agents/packages.md "Shared helpers"), but lists ${runtime.join(", ")}`,
		).toEqual([]);
	});
});
