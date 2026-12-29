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

	it("lists nothing for a file that is unchanged or only reordered", () => {
		expect(dependencyExistsWorkspaceAdded({ base, head: base })).toEqual([]);
	});

	it("lists every entry of a file that is new on this branch", () => {
		expect(dependencyExistsWorkspaceAdded({ base: null, head: base })).toEqual([
			{ name: "zod", spec: "3.0.0" },
		]);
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
