import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dependencyExistsAddedIsListed } from "../apps/app/scripts/dependency-exists-added.ts";

// Every runtime dependency of a Package is an established choice someone gave a reason for, so a
// new library (a retry helper, a Result type, a second schema library) shows up in review as one
// line. A devDependency, of the root or a Package, is listed only to quote its git, URL or jsr spec.
// The Template's own list and test are apps/app/dependencies-allowed.*.
type Manifest = Partial<
	Record<
		| "dependencies"
		| "devDependencies"
		| "optionalDependencies"
		| "peerDependencies",
		Record<string, string>
	>
> & { name: string };

const jsonRead = <T>(path: string): T => {
	const parsed: T = JSON.parse(
		readFileSync(new URL(`../${path}`, import.meta.url), "utf8"),
	);
	return parsed;
};

const allowed = jsonRead<Record<string, unknown>>("dependencies-allowed.json");
const root = jsonRead<Manifest>("package.json");
const manifests = readdirSync(new URL("../packages/", import.meta.url)).map(
	(dir) => jsonRead<Manifest>(`packages/${dir}/package.json`),
);
const runtimeRangesOf = (manifest: Manifest): [string, string][] =>
	Object.entries({
		...manifest.dependencies,
		...manifest.optionalDependencies,
		...manifest.peerDependencies,
	}).filter(([name]) => !name.startsWith("@n8io/baseline-"));
const runtimeOf = (manifest: Manifest): string[] =>
	runtimeRangesOf(manifest).map(([name]) => name);
// docs/agents/packages.md, "Ranges": a caret range, or an exact version with its reason.
const rangeIsFree = (range: string): boolean =>
	/^(?:\^|workspace:|catalog:)/.test(range);
const entryProblems = ({
	allowed,
	packages,
	root,
}: {
	allowed: Record<string, unknown>;
	packages: Manifest[];
	root: Manifest;
}): string[] => {
	const used = new Set(packages.flatMap(runtimeOf));
	return Object.entries(allowed).flatMap(([name, reason]) => [
		...(typeof reason === "string" && reason.trim() !== ""
			? []
			: [`${name}: give it a one-line reason`]),
		...(used.has(name) ||
		[root, ...packages].some((manifest) =>
			dependencyExistsAddedIsListed({
				name,
				reason: typeof reason === "string" ? reason : null,
				spec: manifest.devDependencies?.[name] ?? "",
			}),
		)
			? []
			: [
					`${name} is no Package's runtime dependency: remove it from the list`,
				]),
	]);
};

describe("dependencies-allowed.json", () => {
	it("lists every runtime dependency of every Package", () => {
		const unlisted = manifests.flatMap((manifest) =>
			runtimeOf(manifest)
				.filter((name) => !Object.hasOwn(allowed, name))
				.map(
					(name) =>
						`${manifest.name} depends on ${name}, which is not in dependencies-allowed.json. Add it with a one-line reason, and only for an established, industry-standard library that no dependency here already covers.`,
				),
		);
		expect(unlisted).toEqual([]);
	});

	it("gives each entry a reason and lists only dependencies a Package or the root has", () => {
		expect(entryProblems({ allowed, packages: manifests, root })).toEqual([]);
	});

	it("lists a devDependency only to quote its git, URL or jsr spec", () => {
		const git = "github:owner/tool#v1.0.0";
		const url = "https://example.com/tool.tgz";
		const jsr = "jsr:^1.0.0";
		expect(
			entryProblems({
				allowed: {
					fromGit: `pinned build, \`${git}\``,
					fromJsr: `only on jsr, \`${jsr}\``,
					fromNpm: "quoting `^1.0.0` does not list it",
					fromUrl: `no release yet, \`${url}\``,
					unquoted: "a reason without the spec",
				},
				packages: [
					{
						devDependencies: { fromJsr: jsr, unquoted: git },
						name: "@n8io/baseline-fixture",
					},
				],
				root: {
					devDependencies: { fromGit: git, fromNpm: "^1.0.0", fromUrl: url },
					name: "root",
				},
			}),
		).toEqual([
			"fromNpm is no Package's runtime dependency: remove it from the list",
			"unquoted is no Package's runtime dependency: remove it from the list",
		]);
	});

	it("says why each exact version is pinned", () => {
		const unexplained = manifests.flatMap((manifest) =>
			runtimeRangesOf(manifest)
				.filter(([name, range]) => {
					const reason = allowed[name];
					return (
						!rangeIsFree(range) &&
						!(typeof reason === "string" && reason.includes("pinned exactly"))
					);
				})
				.map(
					([name, range]) =>
						`${manifest.name} pins ${name} at ${range}, with no caret. Write "pinned exactly" and the reason in its dependencies-allowed.json line, or use a caret range.`,
				),
		);
		expect(unexplained).toEqual([]);
	});

	it("tells a caret range from an exact one", () => {
		expect(rangeIsFree("^1.2.3")).toBe(true);
		expect(rangeIsFree("workspace:*")).toBe(true);
		expect(rangeIsFree("1.2.3")).toBe(false);
		expect(rangeIsFree("~1.2.3")).toBe(false);
	});
});
