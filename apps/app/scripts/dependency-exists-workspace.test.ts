import { describe, expect, it } from "vitest";
import { dependencyExistsWorkspaceAdded } from "./dependency-exists-workspace.ts";

const base = `packages:
  - .
catalog:
  zod: 3.0.0
`;

describe("dependencyExistsWorkspaceAdded", () => {
	it("lists a catalog entry that is new or changed", () => {
		const head = `${base}  evil: git+https://example.com/evil.git
`;

		expect(
			dependencyExistsWorkspaceAdded({
				base,
				head: base.replace("3.0.0", "4.0.0"),
			}),
		).toEqual([{ name: "zod", spec: "4.0.0" }]);
		expect(dependencyExistsWorkspaceAdded({ base, head })).toEqual([
			{ name: "evil", spec: "git+https://example.com/evil.git" },
		]);
	});

	it("lists a named catalog and an override by its package name", () => {
		const head = `${base}catalogs:
  react18:
    react: github:evil/react
overrides:
  "lodash@<4": "github:evil/lodash"
  "@scope/tool": "npm:evil@1.0.0"
`;

		expect(dependencyExistsWorkspaceAdded({ base, head })).toEqual([
			{ name: "react", spec: "github:evil/react" },
			{ name: "lodash", spec: "github:evil/lodash" },
			{ name: "@scope/tool", spec: "npm:evil@1.0.0" },
		]);
	});

	it("names the package in an override whose range holds a '>'", () => {
		const head = `${base}overrides:
  "css-what@>=2.0.0 <8.1.0": "github:evil/css-what"
`;

		expect(dependencyExistsWorkspaceAdded({ base, head })).toEqual([
			{ name: "css-what", spec: "github:evil/css-what" },
		]);
	});

	it("throws on a catalog or override value that is not a string", () => {
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: `${base}  bad: 1\n`,
			}),
		).toThrow(TypeError);
	});

	it("refuses a YAML merge key, which pnpm expands into the catalog", () => {
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: `<<: {catalog: {evil: "github:evil/merge"}}\n${base}`,
			}),
		).toThrow(TypeError);
	});

	it("refuses a file that includes other files, which the guard does not read", () => {
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: `include:\n  x.yaml: "*"\n${base}`,
			}),
		).toThrow(TypeError);
	});

	it("names the child package in an override scoped to a parent", () => {
		const head = `${base}overrides:
  "@scope/parent>bar": "github:evil/bar"
  "foo@1>baz": "github:evil/baz"
`;

		expect(dependencyExistsWorkspaceAdded({ base, head })).toEqual([
			{ name: "bar", spec: "github:evil/bar" },
			{ name: "baz", spec: "github:evil/baz" },
		]);
	});

	it("refuses a change to packageExtensions or configDependencies, which the guard does not read", () => {
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: `${base}packageExtensions:
  express:
    dependencies:
      typo: "1.0.0"
`,
			}),
		).toThrow(TypeError);
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: `${base}configDependencies:
  tool: "1.0.0"
`,
			}),
		).toThrow(TypeError);
	});

	it("throws on a catalog, catalogs or overrides section that is not a mapping", () => {
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: "packages:\n  - .\ncatalog:\n  - zod\n",
			}),
		).toThrow(TypeError);
	});

	it("refuses a root that is not a mapping, rather than reading it as empty", () => {
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: "- zod\n",
			}),
		).toThrow(TypeError);
	});

	it("lists nothing for a file that is unchanged", () => {
		expect(dependencyExistsWorkspaceAdded({ base, head: base })).toEqual([]);
	});

	it("throws on a file it cannot parse, rather than passing it", () => {
		expect(() =>
			dependencyExistsWorkspaceAdded({
				base,
				head: "catalog:\n  zod: [unterminated\n",
			}),
		).toThrow(TypeError);
	});
});
