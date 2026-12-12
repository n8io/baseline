import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// docs/agents/libraries.md lists the stack's versions so an agent reads current docs instead of
// remembering old ones. A version that drifts from the manifest makes the doc a lie.
const root = new URL("../", import.meta.url);

const read = (path: string) => readFileSync(new URL(path, root), "utf8");

type Row = { docs: string; name: string; version: string };

const rowsRead = (text: string): Row[] =>
	text
		.split("\n")
		.filter((line) => line.startsWith("|"))
		.map((line) => line.split("|").map((cell) => cell.trim()))
		.map(([, name = "", version = "", docs = ""]) => ({ docs, name, version }))
		.filter(
			({ name }) => name !== "" && name !== "Library" && !/^-+$/.test(name),
		);

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const jsonRead = (path: string): Record<string, unknown> => {
	const parsed: unknown = JSON.parse(read(path));
	return isRecord(parsed) ? parsed : {};
};

const specifierRead = (manifest: Record<string, unknown>, name: string) =>
	["dependencies", "devDependencies"]
		.map((field) => manifest[field])
		.filter(isRecord)
		.map((deps) => deps[name])
		.find((specifier) => typeof specifier === "string");

const manifest = jsonRead("apps/app/package.json");
const rootManifest = jsonRead("package.json");

const expectedRead = (name: string): unknown =>
	name === "node"
		? read(".node-version").trim()
		: name === "pnpm"
			? String(rootManifest["packageManager"]).replace(/^pnpm@/, "")
			: specifierRead(manifest, name);

const rows = rowsRead(read("docs/agents/libraries.md"));

describe("docs/agents/libraries.md", () => {
	it("lists libraries", () => {
		expect(rows.length).toBeGreaterThan(10);
	});

	it("matches the versions in the manifests", () => {
		expect(
			rows
				.filter(({ name, version }) => expectedRead(name) !== version)
				.map(
					({ name, version }) =>
						`${name}: doc says ${version}, manifest says ${expectedRead(name) ?? "nothing (not a dependency)"}`,
				),
		).toEqual([]);
	});

	it("gives each library an https docs link", () => {
		expect(
			rows
				.filter(({ docs }) => {
					try {
						return new URL(docs).protocol !== "https:";
					} catch {
						return true;
					}
				})
				.map(({ name }) => name),
		).toEqual([]);
	});

	it("keeps the rows in alphabetical order", () => {
		const names = rows.map(({ name }) => name);
		expect(names).toEqual([...names].sort());
	});
});
