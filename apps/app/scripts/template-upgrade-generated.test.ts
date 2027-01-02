import { describe, expect, it } from "vitest";
import { overridesKeep, rangesKeep } from "./template-upgrade-generated.ts";

const manifest = (dependencies: Record<string, string>): string =>
	`${JSON.stringify({ dependencies, name: "app" }, null, "\t")}\n`;
const manifestFiles = (dependencies: Record<string, string>) => [
	{ path: "package.json", text: manifest(dependencies) },
];
const path = "package.json";
const workspace = (...lines: string[]): string =>
	["overrides:", '  "a>qs": ">=6.16.1"', ...lines, ""].join("\n");
const workspaceFiles = (...lines: string[]) => [
	{ path: "pnpm-workspace.yaml", text: workspace(...lines) },
];

describe("rangesKeep", () => {
	it("counts a range the Project moved as the old release's, and targets the higher one", () => {
		const renders = rangesKeep({
			path,
			from: manifestFiles({ hono: "^5.0.1", vite: "^8.4.4", zod: "^4.6.7" }),
			project: manifest({ hono: "^5.0.3", vite: "^8.4.6", zod: "^4.6.7" }),
			to: manifestFiles({ hono: "^5.0.1", vite: "^9.0.0", zod: "^4.7.0" }),
		});

		expect(renders).toEqual({
			from: manifestFiles({ hono: "^5.0.3", vite: "^8.4.6", zod: "^4.6.7" }),
			to: manifestFiles({ hono: "^5.0.3", vite: "^9.0.0", zod: "^4.7.0" }),
		});
	});

	it("leaves a dependency only one side has to the merge, and a fork the Template moves", () => {
		const renders = rangesKeep({
			path,
			from: manifestFiles({ gone: "^1.0.0", pg: "^8.0.0" }),
			project: manifest({
				gone: "^1.1.0",
				own: "^1.0.0",
				pg: "npm:pg-fork@^8.0.0",
			}),
			to: manifestFiles({ pg: "^9.0.0" }),
		});

		expect(renders).toEqual({
			from: manifestFiles({ gone: "^1.0.0", pg: "^8.0.0" }),
			to: manifestFiles({ pg: "^9.0.0" }),
		});
	});

	it("keeps what the Project chose where the Template did not move: a lower pin, a fork", () => {
		const release = manifestFiles({ hono: "^5.0.1", pg: "^8.0.0" });
		const own = { hono: "5.0.0", pg: "npm:pg-fork@^1.0.0" };
		const renders = rangesKeep({
			from: release,
			path,
			project: manifest(own),
			to: release,
		});

		expect(renders).toEqual({
			from: manifestFiles(own),
			to: manifestFiles(own),
		});
	});

	it("leaves renders without a package.json alone", () => {
		expect(rangesKeep({ from: [], path, project: "{}", to: [] })).toEqual({
			from: [],
			to: [],
		});
	});
});

describe("overridesKeep", () => {
	it("gives both renders the Project's automatic overrides, and the target the ones the Template gained", () => {
		const renders = overridesKeep({
			from: workspaceFiles("  glob@<14.0.0: ^14.0.0"),
			project: workspace(
				"  glob@<15.0.14: ^15.0.14",
				"  ws@>=8.0.0 <8.21.3: ^8.21.3",
			),
			to: workspaceFiles(
				"  css-what@<8.1.0: ^8.1.0",
				"  glob@<14.0.0: ^14.0.0",
			),
		});

		expect(renders).toEqual({
			from: workspaceFiles(
				"  glob@<15.0.14: ^15.0.14",
				"  ws@>=8.0.0 <8.21.3: ^8.21.3",
			),
			to: [
				{
					path: "pnpm-workspace.yaml",
					text: workspace(
						"  glob@<15.0.14: ^15.0.14",
						"  ws@>=8.0.0 <8.21.3: ^8.21.3",
					).replace("overrides:\n", "overrides:\n  css-what@<8.1.0: ^8.1.0\n"),
				},
			],
		});
	});

	it("keeps the overrides in their block when the release adds one after it, and counts a key once however it is quoted", () => {
		const own = "  '@babel/core@<7.29.6': ^7.29.6\n";
		const renders = overridesKeep({
			from: workspaceFiles(),
			project: `${workspace()}${own}`,
			to: [
				{
					path: "pnpm-workspace.yaml",
					text: `${workspace('  "@babel/core@<7.29.6": ^7.29.6')}auditConfig:\n  ignoreGhsas: []\n`,
				},
			],
		});

		expect(renders.to).toEqual([
			{
				path: "pnpm-workspace.yaml",
				text: `${workspace()}${own}auditConfig:\n  ignoreGhsas: []\n`,
			},
		]);
	});

	it("keeps an override a person wrote where the Template has it", () => {
		const renders = overridesKeep({
			from: workspaceFiles(),
			project: workspace(),
			to: workspaceFiles("  minimatch: '>=11.0.1'"),
		});

		expect(renders.to).toEqual(workspaceFiles("  minimatch: '>=11.0.1'"));
	});

	it("leaves renders without a workspace file alone", () => {
		expect(overridesKeep({ from: [], project: "", to: [] })).toEqual({
			from: [],
			to: [],
		});
	});
});
