import { once } from "node:events";
import {
	appendFileSync,
	cpSync,
	type DisposableTempDir,
	existsSync,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { npmTarballsWait } from "./npm-tarballs-wait.ts";
import { gitRun } from "./process-run.ts";
import { filesWrite } from "./template-render-tree.ts";
import type { TemplateFile } from "./template-render-types.ts";
import type { UpgradeTools } from "./template-upgrade-commit.ts";
import { droppedImportsFind } from "./template-upgrade-imports.ts";
import {
	changelogBetween,
	languageKeep,
	secretKeep,
	workspaceExcludesDedupe,
} from "./template-upgrade-keep.ts";
import { templateUpgradeRun } from "./template-upgrade-run.ts";

// Reads and runs no file of the app, only its imports and a temporary folder.

// What the run says and which package scripts it runs, in place of the console and pnpm.
const runCapture = () => {
	const errors: string[] = [];
	const logs: string[] = [];
	const scripts: string[] = [];
	return {
		errors,
		logs,
		output: {
			error: (line: string) => errors.push(line),
			log: (line: string) => logs.push(line),
		},
		pnpm: (args: string[]) => scripts.push(args.join(" ")),
		scripts,
		tarballsWait: async () => {
			scripts.push("wait");
		},
	};
};

// A Project that kept every piece.
const piecePackages = {
	"@n8io/baseline-analytics": "1.0.0",
	"@n8io/baseline-cache": "1.0.0",
	"@n8io/baseline-error-tracking": "1.0.0",
	"@n8io/baseline-live": "1.0.0",
	"@n8io/baseline-queue": "1.0.0",
	"@n8io/baseline-redis": "1.0.0",
	"react-router": "1.0.0",
};

const manifest = `${JSON.stringify({ dependencies: piecePackages, name: "invoicing" }, null, "\t")}\n`;
const releaseManifest = JSON.stringify({
	dependencies: piecePackages,
	name: "app",
});
const lockfile = "biome: 2.6.5\nzod: 4.6.7\n";
const releases: Record<string, TemplateFile[]> = {
	"1.0.0": [
		{ path: "CONTEXT.md", text: "# Template.\n" },
		{ path: "package.json", text: releaseManifest },
		{ path: "pnpm-lock.yaml", text: "biome: 2.6.5\n" },
		{ path: "src/a.ts", text: "one\ntwo\nthree\nfour\nfive\n" },
	],
	"1.1.0": [
		{
			path: "CHANGELOG.md",
			text: "# app\n\n## 1.1.0\n\n- Four is 4.\n\n## 1.0.0\n\n- First.\n",
		},
		{ path: "CONTEXT.md", text: "# Template.\n" },
		{ path: "package.json", text: releaseManifest },
		{ path: "pnpm-lock.yaml", text: "biome: 2.6.7\n" },
		{ path: "src/a.ts", text: "one\ntwo\nthree\n4\nfive\n" },
		{ path: "src/b.ts", text: "new\n" },
	],
};
const tools: UpgradeTools = {
	fetch: (version) => releases[version] ?? [],
	finish: () => {},
};

// One initialised repo for the file, so each test copies it instead of spawning git to init and
// configure its own; the spawns are what a slow runner multiplies past the timeout. `core.fsync = none`:
// the repos are throwaway, and each commit or cherry-pick would otherwise wait on the runner's disk to
// flush objects nobody will read back after a crash.
const base = mkdtempDisposableSync(join(tmpdir(), "template-upgrade-base-"));

beforeAll(() => {
	gitRun(base.path, ["init", "--quiet", "--initial-branch=main"]);
	appendFileSync(
		join(base.path, ".git/config"),
		"[user]\n\temail = test@example.com\n\tname = Test\n[core]\n\tfsync = none\n",
	);
});

afterAll(() => base[Symbol.dispose]());

// A copy of the initialised repo with `files` committed as the project.
const repoCreate = (files: Record<string, string>): DisposableTempDir => {
	const folder = mkdtempDisposableSync(join(tmpdir(), "template-upgrade-"));
	cpSync(base.path, folder.path, { recursive: true });
	filesWrite(
		folder.path,
		Object.entries(files).map(([path, text]) => ({ path, text })),
	);
	gitRun(folder.path, ["add", "."]);
	gitRun(folder.path, ["commit", "--quiet", "-m", "project"]);
	return folder;
};

// A project rendered from 1.0.0 and committed, with `a.ts` as the project left it.
const projectCreate = (a: string): DisposableTempDir =>
	repoCreate({
		".template.json": '{ "release": "1.0.0", "description": "Invoices." }\n',
		"CONTEXT.md": "# Invoices.\n",
		"package.json": manifest,
		"pnpm-lock.yaml": lockfile,
		"src/a.ts": a,
		"src/contexts/.gitkeep": "",
	});

describe("droppedImportsFind", () => {
	const manifestOf = (names: string[]) =>
		JSON.stringify({
			dependencies: Object.fromEntries(names.map((name) => [name, "^1.0.0"])),
		});
	const files = [
		{
			path: "src/a.tsx",
			text: 'import { a } from "@scope/pack/sub";\nconst b = await import("gone");\nimport "./local.ts";\nimport "#env";\nimport fs from "node:fs";\n',
		},
		{ path: "docs/x.ts", text: 'import "gone";\n' },
	];

	it("names each dropped package that code under src, test, scripts or clients still imports", () => {
		expect(
			droppedImportsFind({
				before: manifestOf(["@scope/pack", "gone", "kept", "unused"]),
				after: manifestOf(["kept"]),
				files,
			}),
		).toEqual([
			{ name: "@scope/pack", paths: ["src/a.tsx"], range: "^1.0.0" },
			{ name: "gone", paths: ["src/a.tsx"], range: "^1.0.0" },
		]);
	});

	it("finds nothing when no import loses its dependency", () => {
		expect(
			droppedImportsFind({
				before: manifestOf(["gone"]),
				after: manifestOf(["gone"]),
				files,
			}),
		).toEqual([]);
	});
});

describe("templateUpgradeRun", () => {
	it("merges the template's change into the project's own edits, without committing", async () => {
		using folder = projectCreate("ONE\ntwo\nthree\nfour\nfive\n");
		const app = folder.path;
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.1.0",
				tools,
				...run,
			}),
		).toBe(0);
		expect(readFileSync(join(app, "src/a.ts"), "utf8")).toBe(
			"ONE\ntwo\nthree\n4\nfive\n",
		);
		expect(readFileSync(join(app, "src/b.ts"), "utf8")).toBe("new\n");
		expect(readFileSync(join(app, "package.json"), "utf8")).toBe(manifest);
		expect(readFileSync(join(app, "pnpm-lock.yaml"), "utf8")).toBe(lockfile);
		expect(
			JSON.parse(readFileSync(join(app, ".template.json"), "utf8")).release,
		).toBe("1.1.0");
		expect(gitRun(app, ["rev-list", "--count", "HEAD"]).trim()).toBe("1");
		expect(run.scripts).toEqual([
			"install --lockfile-only",
			"wait",
			"install",
			"format",
			"check",
			"test",
		]);
		expect(run.logs.join("\n")).toContain("- Four is 4.");
	});

	it("brings no removed piece back: not its package, its file or its blocks", async () => {
		const manifestOf = (analytics: boolean) =>
			`${JSON.stringify(
				{
					dependencies: analytics
						? piecePackages
						: {
								...piecePackages,
								"@n8io/baseline-analytics": undefined,
								"@n8io/baseline-redis": undefined,
							},
					name: "app",
				},
				null,
				"\t",
			)}\n`;
		const blocks = (changed: string) =>
			`import a from "a";\n// piece-start: analytics\nanalyticsOpen();\n// piece-end: analytics\n${changed}\n`;
		const release = (changed: string): TemplateFile[] => [
			{ path: "package.json", text: manifestOf(true) },
			{ path: "src/analytics-open.ts", text: "export {};\n" },
			{ path: "src/redis-open.ts", text: "export {};\n" },
			{ path: "src/a.ts", text: blocks(changed) },
		];
		const pieces: Record<string, TemplateFile[]> = {
			"2.0.0": release("old"),
			"2.1.0": release("new"),
		};
		using folder = repoCreate({
			".template.json": '{ "release": "2.0.0", "description": "Invoices." }\n',
			"package.json": manifestOf(false),
			"src/a.ts": 'import a from "a";\nold\n',
		});
		const app = folder.path;

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "2.1.0",
				...runCapture(),
				tools: { fetch: (v) => pieces[v] ?? [], finish: () => {} },
			}),
		).toBe(0);
		expect(readFileSync(join(app, "package.json"), "utf8")).toBe(
			manifestOf(false),
		);
		expect(existsSync(join(app, "src/analytics-open.ts"))).toBe(false);
		expect(existsSync(join(app, "src/redis-open.ts"))).toBe(false);
		expect(readFileSync(join(app, "src/a.ts"), "utf8")).toBe(
			'import a from "a";\nnew\n',
		);
	});

	it("deletes a file the target release lists for a removed piece that the Project still has", async () => {
		const manifestOf = `${JSON.stringify(
			{
				dependencies: {
					...piecePackages,
					"@n8io/baseline-analytics": undefined,
					"@n8io/baseline-redis": undefined,
				},
				name: "app",
			},
			null,
			"\t",
		)}\n`;
		const release = (): TemplateFile[] => [
			{
				path: "package.json",
				text: `${JSON.stringify({ dependencies: piecePackages, name: "app" }, null, "\t")}\n`,
			},
			{ path: "src/a.ts", text: "a\n" },
		];
		using folder = repoCreate({
			".template.json": '{ "release": "2.0.0", "description": "Invoices." }\n',
			"package.json": manifestOf,
			"src/a.ts": "a\n",
			"src/analytics-open.test.ts": "left behind\n",
		});
		const app = folder.path;

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "2.1.0",
				...runCapture(),
				tools: { fetch: () => release(), finish: () => {} },
			}),
		).toBe(0);
		expect(existsSync(join(app, "src/analytics-open.test.ts"))).toBe(false);
	});

	it("brings a piece new in the target release, and keeps the SDK files the Project generated", async () => {
		const manifestOf = (sdk: boolean) =>
			`${JSON.stringify(
				{
					dependencies: piecePackages,
					...(sdk ? { devDependencies: { orval: "8.48.0" } } : {}),
					name: "app",
				},
				null,
				"\t",
			)}\n`;
		const sdkFiles = (title: string): TemplateFile[] => [
			{
				path: "clients/sdk/openapi.json",
				text: `{"info":{"title":"app","version":"${title}"},"paths":{}}`,
			},
			{ path: "scripts/sdk-generate.ts", text: `// ${title}\n` },
		];
		const pieces: Record<string, TemplateFile[]> = {
			"3.0.0": [{ path: "package.json", text: manifestOf(false) }],
			"3.1.0": [
				{ path: "package.json", text: manifestOf(true) },
				...sdkFiles("3.1"),
			],
			"3.2.0": [
				{ path: "package.json", text: manifestOf(true) },
				...sdkFiles("3.2"),
			],
		};
		using folder = repoCreate({
			".template.json": '{ "release": "3.0.0", "description": "Invoices." }\n',
			"package.json": manifestOf(false),
		});
		const app = folder.path;
		const upgrade = (to: string) =>
			templateUpgradeRun({
				appDirectory: app,
				to,
				...runCapture(),
				tools: { fetch: (v) => pieces[v] ?? [], finish: () => {} },
			});

		expect(await upgrade("3.1.0")).toBe(0);
		expect(readFileSync(join(app, "scripts/sdk-generate.ts"), "utf8")).toBe(
			"// 3.1\n",
		);
		expect(readFileSync(join(app, "package.json"), "utf8")).toContain(
			'"orval"',
		);

		// The Project regenerates its SDK; the next upgrade leaves the generated file alone.
		writeFileSync(join(app, "clients/sdk/openapi.json"), '{"title":"own"}\n');
		gitRun(app, ["add", "."]);
		gitRun(app, ["commit", "--quiet", "-m", "upgrade"]);
		expect(await upgrade("3.2.0")).toBe(0);
		expect(readFileSync(join(app, "clients/sdk/openapi.json"), "utf8")).toBe(
			'{"title":"own"}\n',
		);
		expect(readFileSync(join(app, "scripts/sdk-generate.ts"), "utf8")).toBe(
			"// 3.2\n",
		);
	});

	// One upgrade per test: two in one test double its spawns and stood out as the slowest.
	const cliUpgrade = async (sdk: boolean) => {
		const manifestOf = (withSdk: boolean) =>
			`${JSON.stringify(
				{
					dependencies: piecePackages,
					...(withSdk ? { devDependencies: { orval: "8.48.0" } } : {}),
					name: "app",
				},
				null,
				"\t",
			)}\n`;
		const sdkFile = { path: "clients/sdk/index.ts", text: "// sdk\n" };
		const cliFile = { path: "clients/cli/package.json", text: "{}\n" };
		// The Template always has the SDK; the Project may have removed it.
		const template = (files: TemplateFile[]): TemplateFile[] => [
			{ path: "package.json", text: manifestOf(true) },
			sdkFile,
			...files,
		];
		const pieces: Record<string, TemplateFile[]> = {
			"4.0.0": template([]),
			"4.1.0": template([cliFile]),
		};
		const folder = repoCreate({
			".template.json": '{ "release": "4.0.0", "description": "Invoices." }\n',
			"package.json": manifestOf(sdk),
			...(sdk ? { [sdkFile.path]: sdkFile.text } : {}),
		});
		expect(
			await templateUpgradeRun({
				appDirectory: folder.path,
				to: "4.1.0",
				...runCapture(),
				tools: { fetch: (v) => pieces[v] ?? [], finish: () => {} },
			}),
		).toBe(0);
		return folder;
	};

	it("brings the cli to a Project with the SDK", async () => {
		using folder = await cliUpgrade(true);
		expect(existsSync(join(folder.path, "clients/cli/package.json"))).toBe(
			true,
		);
	});

	it("keeps the cli out of a Project that removed the SDK", async () => {
		using folder = await cliUpgrade(false);
		expect(existsSync(join(folder.path, "clients/cli"))).toBe(false);
	});

	it("exits before the checks when the project is already on the target release", async () => {
		using folder = projectCreate("one\ntwo\nthree\nfour\nfive\n");
		const app = folder.path;
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.0.0",
				tools,
				...run,
			}),
		).toBe(0);
		expect(run.logs.join("\n")).toContain(
			"already on release 1.0.0; nothing to upgrade",
		);
		expect(run.scripts).toEqual([]);
		expect(gitRun(app, ["status", "--porcelain"])).toBe("");
	});

	it("leaves conflict markers and exits 1 when both sides changed the same line", async () => {
		using folder = projectCreate("one\ntwo\nthree\nFOUR\nfive\n");
		const app = folder.path;
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.1.0",
				tools,
				...run,
			}),
		).toBe(1);
		expect(readFileSync(join(app, "src/a.ts"), "utf8")).toMatch(
			/<<<<<<< [^\n]*\nFOUR\n=======\n4\n>>>>>>> /,
		);
		expect(run.errors.join("\n")).toContain("conflicts in src/a.ts");
		expect(run.errors.join("\n")).toContain("The merge is left staged");
		expect(run.errors.join("\n")).toContain("then commit");
		expect(run.errors.join("\n")).toContain("src/a.ts:\n    FOUR");
		expect(run.scripts).toEqual(["exec biome format --write .template.json"]);
		expect(run.errors.join("\n")).not.toContain("pnpm format");
	});

	it("meets no conflict in what bots and generators wrote in the Project", async () => {
		const releaseOf = ({
			envTypes,
			overrides,
			zod,
		}: {
			envTypes: string;
			overrides: string;
			zod: string;
		}): TemplateFile[] => [
			{
				path: "package.json",
				text: `${JSON.stringify({ dependencies: { ...piecePackages, zod }, name: "invoicing" }, null, "\t")}\n`,
			},
			{ path: "pnpm-workspace.yaml", text: `overrides:\n${overrides}` },
			{ path: "src/env.d.ts", text: envTypes },
		];
		const [from, to] = [
			releaseOf({
				envTypes: "type A_1 = 1;\n",
				overrides: "  ws@<1.0.0: ^1.0.0\n",
				zod: "^4.6.0",
			}),
			releaseOf({
				envTypes: "type A_2 = 2;\n",
				overrides: "  glob@<2.0.0: ^2.0.0\n",
				zod: "^5.0.0",
			}),
		];
		using project = repoCreate({
			".template.json": '{ "release": "1.0.0", "description": "Invoices." }\n',
			...Object.fromEntries(
				releaseOf({
					envTypes: "type A_3 = 3;\n",
					// What security-fix.yml's issue asks a person to add.
					overrides: "  ws@<1.1.0: ^1.1.0\nauditConfig:\n  ignoreGhsas: []\n",
					zod: "^4.6.7",
				}).map(({ path, text }) => [path, text]),
			),
			"src/contexts/.gitkeep": "",
		});
		const { errors, output, pnpm, tarballsWait } = runCapture();

		const code = await templateUpgradeRun({
			appDirectory: project.path,
			output,
			pnpm,
			tarballsWait,
			to: "1.1.0",
			tools: {
				fetch: (version) => (version === "1.0.0" ? from : to),
				finish: () => {},
			},
		});

		expect(errors).toEqual([]);
		expect(code).toBe(0);
		const read = (path: string) =>
			readFileSync(join(project.path, path), "utf8");
		expect(JSON.parse(read("package.json"))).toMatchObject({
			dependencies: { zod: "^5.0.0" },
		});
		expect(read("pnpm-workspace.yaml")).toBe(
			"overrides:\n  glob@<2.0.0: ^2.0.0\n  ws@<1.1.0: ^1.1.0\nauditConfig:\n  ignoreGhsas: []\n",
		);
		expect(read("src/env.d.ts")).toBe("type A_3 = 3;\n");
	});

	it("follows the renames the release lists in the Project's own code", async () => {
		const release = (identifier: string, extra: TemplateFile[]) => [
			{ path: "CONTEXT.md", text: "# Template.\n" },
			{ path: "package.json", text: releaseManifest },
			{ path: "src/a.ts", text: `export const ${identifier} = 1;\n` },
			...extra,
		];
		const renames: Record<string, TemplateFile[]> = {
			"1.0.0": release("oldName", []),
			"1.1.0": release("newName", [
				{
					path: "template-renames.json",
					text: JSON.stringify([
						{ release: "1.1.0", identifiers: { oldName: "newName" } },
					]),
				},
			]),
		};
		using folder = projectCreate("export const oldName = 1;\n");
		const app = folder.path;
		writeFileSync(join(app, "src/own.ts"), "oldName();\n");
		gitRun(app, ["add", "."]);
		gitRun(app, ["commit", "--quiet", "-m", "own"]);
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.1.0",
				...run,
				tools: { fetch: (v) => renames[v] ?? [], finish: () => {} },
			}),
		).toBe(0);
		expect(readFileSync(join(app, "src/own.ts"), "utf8")).toBe("newName();\n");
		expect(existsSync(join(app, "template-renames.json"))).toBe(false);
		expect(run.logs.join("\n")).toContain("src/own.ts");
	});

	it("keeps the Project's contexts in CONTEXT-MAP.md when the Template changes its columns", async () => {
		const table = (columns: string, rows: string) =>
			`## Contexts\n\n${columns}\n| --- | --- |\n${rows}\n`;
		const maps: Record<string, TemplateFile[]> = {
			"1.0.0": [
				{
					path: "CONTEXT-MAP.md",
					text: table("| Context | Language |", "| `foo` | `f.md` |"),
				},
			],
			"1.1.0": [
				{
					path: "CONTEXT-MAP.md",
					text: table("| Context | Docs |", "| `foo` | `f.md` |"),
				},
			],
		};
		using folder = projectCreate("x\n");
		const app = folder.path;
		writeFileSync(
			join(app, "CONTEXT-MAP.md"),
			table("| Context | Language |", "| `league` | `l.md` |"),
		);
		gitRun(app, ["add", "."]);
		gitRun(app, ["commit", "--quiet", "-m", "map"]);

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.1.0",
				...runCapture(),
				tools: { fetch: (v) => maps[v] ?? [], finish: () => {} },
			}),
		).toBe(0);
		const text = readFileSync(join(app, "CONTEXT-MAP.md"), "utf8");
		expect(text).toContain("| Docs");
		expect(text).toContain("`league`");
		expect(text).not.toContain("`foo`");
	});

	it("asks for pnpm format when Biome cannot format .template.json on a conflict", async () => {
		using folder = projectCreate("one\ntwo\nthree\nFOUR\nfive\n");
		const app = folder.path;
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.1.0",
				tools,
				...run,
				pnpm: () => {
					throw new Error("biome.json holds conflict markers");
				},
			}),
		).toBe(1);
		expect(run.errors.join("\n")).toContain("conflicts in src/a.ts");
		expect(run.errors.join("\n")).toContain(
			"pnpm install, pnpm format, pnpm check and pnpm test",
		);
	});

	it("stops before the install when the Template dropped a dependency the Project still imports", async () => {
		const manifestOf = (icons: boolean) =>
			`${JSON.stringify({ dependencies: { ...(icons ? { "lucide-react": "^1.2.3" } : {}), "react-router": "1.0.0" }, name: "app" }, null, "\t")}\n`;
		const release = (icons: boolean, a: string): TemplateFile[] => [
			{ path: "package.json", text: manifestOf(icons) },
			{ path: "src/a.ts", text: a },
		];
		const drops: Record<string, TemplateFile[]> = {
			"3.0.0": release(true, "one\ntwo\nthree\nfour\nfive\n"),
			"3.1.0": release(false, "one\ntwo\nthree\n4\nfive\n"),
		};
		using folder = repoCreate({
			".template.json": '{ "release": "3.0.0", "description": "Invoices." }\n',
			"package.json": manifestOf(true),
			"src/a.ts":
				'import { Check } from "lucide-react";\none\ntwo\nthree\nfour\nfive\n',
		});
		const app = folder.path;
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "3.1.0",
				...run,
				tools: { fetch: (v) => drops[v] ?? [], finish: () => {} },
			}),
		).toBe(1);
		expect(run.errors.join("\n")).toContain("lucide-react (src/a.ts)");
		expect(run.errors.join("\n")).toContain("pnpm add lucide-react@^1.2.3");
		expect(run.scripts).toEqual([]);
	});

	it("renders a release with that release's own render code", async () => {
		using folder = projectCreate("one\ntwo\nthree\nfour\nfive\n");
		const app = folder.path;
		const own = {
			path: "scripts/template-render-tree.ts",
			text: 'export const templateFilesRender = (files) => [...files.filter((f) => f.path !== "scripts/template-render-tree.ts"), { path: "src/own.ts", text: "own\\n" }];\n',
		};
		const withOwn: UpgradeTools = {
			...tools,
			fetch: (version) =>
				version === "1.2.0"
					? [...(releases["1.0.0"] ?? []), own]
					: tools.fetch(version),
		};

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.2.0",
				tools: withOwn,
				...runCapture(),
			}),
		).toBe(0);
		expect(readFileSync(join(app, "src/own.ts"), "utf8")).toBe("own\n");
	});

	it("renders a release whose render code is split into modules", async () => {
		using folder = projectCreate("one\ntwo\nthree\nfour\nfive\n");
		const app = folder.path;
		const entry = {
			path: "scripts/template-render-tree.ts",
			text: 'import { ownFile } from "./template-render-own.ts";\nexport const templateFilesRender = (files) => [...files.filter((f) => !f.path.startsWith("scripts/")), ownFile];\n',
		};
		const part = {
			path: "scripts/template-render-own.ts",
			text: 'export const ownFile = { path: "src/own.ts", text: "split\\n" };\n',
		};
		const withSplit: UpgradeTools = {
			...tools,
			fetch: (version) =>
				version === "1.2.0"
					? [...(releases["1.0.0"] ?? []), entry, part]
					: tools.fetch(version),
		};

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.2.0",
				tools: withSplit,
				...runCapture(),
			}),
		).toBe(0);
		expect(readFileSync(join(app, "src/own.ts"), "utf8")).toBe("split\n");
	});

	it("installs only after npm serves the tarballs the lockfile names, and says so when it never does", async () => {
		let asked = 0;
		const server = createServer((_request, response) => {
			asked += 1;
			response.writeHead(asked > 2 ? 200 : 404).end();
		});
		server.listen(0, "127.0.0.1");
		await once(server, "listening");
		const registry = Object.assign(new URL("http://127.0.0.1"), {
			port: String((server.address() as AddressInfo).port),
		}).origin;
		try {
			using folder = projectCreate("one\ntwo\nthree\nfour\nfive\n");
			const app = folder.path;
			writeFileSync(
				join(app, "pnpm-lock.yaml"),
				"packages:\n\n  '@n8io/baseline-id@1.0.0':\n    resolution: {}\n",
			);
			gitRun(app, ["commit", "--quiet", "-am", "lockfile"]);
			const run = runCapture();
			expect(
				await templateUpgradeRun({
					appDirectory: app,
					to: "1.1.0",
					tools,
					...run,
					tarballsWait: () =>
						npmTarballsWait({
							directory: app,
							intervalMs: 5,
							log: () => {},
							registry,
						}),
				}),
			).toBe(0);
			expect(asked).toBe(3);
			expect(run.scripts[0]).toBe("install --lockfile-only");
			expect(run.scripts[1]).toBe("install");
		} finally {
			server.close();
		}
	});

	it("runs no package of the release with --merge-only", async () => {
		const release = (text: string): TemplateFile[] => [
			{ path: "package.json", text: manifest },
			{ path: "src/a.ts", text },
		];
		using project = repoCreate({
			".template.json": '{ "release": "1.0.0", "description": "Invoices." }\n',
			"package.json": manifest,
			"src/a.ts": "one\n",
			"src/contexts/.gitkeep": "",
		});
		const run = runCapture();

		const code = await templateUpgradeRun({
			appDirectory: project.path,
			mergeOnly: true,
			to: "1.1.0",
			tools: {
				fetch: (version) => release(version === "1.0.0" ? "one\n" : "ONE\n"),
				finish: () => {},
			},
			...run,
		});

		expect(run.errors).toEqual([]);
		expect(code).toBe(0);
		expect(readFileSync(join(project.path, "src/a.ts"), "utf8")).toBe("ONE\n");
		expect(run.scripts).toEqual(["install --lockfile-only", "wait"]);
	});

	it("stops before installing when the wait runs out, and names the reason", async () => {
		using folder = projectCreate("one\ntwo\nthree\nfour\nfive\n");
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: folder.path,
				to: "1.1.0",
				tools,
				...run,
				tarballsWait: async () => {
					throw new Error("npm still answers 404 for baseline-id");
				},
			}),
		).toBe(1);
		expect(run.errors.join("\n")).toContain(
			"the install could not start: npm still answers 404 for baseline-id",
		);
		expect(run.errors.join("\n")).toContain("Run pnpm install, pnpm format");
		expect(run.scripts).toEqual(["install --lockfile-only"]);
	});

	it("refuses a dirty working tree", async () => {
		using folder = projectCreate("one\ntwo\nthree\nfour\nfive\n");
		const app = folder.path;
		writeFileSync(join(app, "src/a.ts"), "dirty\n");
		const run = runCapture();

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "1.1.0",
				tools,
				...run,
			}),
		).toBe(1);
		expect(run.errors.join("\n")).toContain("working tree has changes");
	});
});

describe("changelogBetween", () => {
	it("keeps the releases after the old one up to the new one", () => {
		const changelog =
			"# app\n\n## 1.10.0\n\n- C\n\n## 1.2.0\n\n- B\n\n## 1.1.0\n\n- A\n";

		expect(changelogBetween({ changelog, from: "1.1.0", to: "1.10.0" })).toBe(
			"## 1.10.0\n\n- C\n\n## 1.2.0\n\n- B",
		);
	});
});

describe("workspaceExcludesDedupe", () => {
	const template = 'minimumReleaseAgeExclude:\n  - "@n8io/baseline-*"\n';
	const pnpmList =
		'minimumReleaseAgeExclude:\n  - "@n8io/baseline-authn@2.0.0"\n  - "@n8io/baseline-cache@2.0.0"\n';

	it("drops the exact-version list pnpm wrote when the template brings its own", () => {
		expect(
			workspaceExcludesDedupe(
				`${template}allowBuilds:\n  a: true\n${pnpmList}x: 1\n`,
			),
		).toBe(`${template}allowBuilds:\n  a: true\nx: 1\n`);
	});

	it("keeps a single list, even one of exact versions", () => {
		expect(workspaceExcludesDedupe(pnpmList)).toBe(pnpmList);
	});

	it("keeps a second list that names anything but baseline versions", () => {
		const other = 'minimumReleaseAgeExclude:\n  - "react@19.0.0"\n';
		expect(workspaceExcludesDedupe(`${template}${other}`)).toBe(
			`${template}${other}`,
		);
	});
});

describe("languageKeep", () => {
	const language = "## Language\n\n**Invoice**:\nA bill.\n";

	it("carries the Project's terms into every render's CONTEXT.md", () => {
		const files = [
			{
				path: "CONTEXT.md",
				text: "# T.\n\n## Architecture\n\nold\n\n## Language\n",
			},
			{ path: "src/a.ts", text: "a\n" },
		];

		expect(languageKeep({ files, project: `# Mine.\n\n${language}` })).toEqual([
			{
				path: "CONTEXT.md",
				text: `# T.\n\n## Architecture\n\nold\n\n${language}`,
			},
			{ path: "src/a.ts", text: "a\n" },
		]);
		expect(
			languageKeep({
				files: [
					{ path: "CONTEXT.md", text: "# T.\n\n## Architecture\n\nnew\n" },
				],
				project: `# Mine.\n\n${language}`,
			}),
		).toEqual([
			{
				path: "CONTEXT.md",
				text: `# T.\n\n## Architecture\n\nnew\n\n${language}`,
			},
		]);
	});

	it("leaves the renders alone when the Project has no terms there", () => {
		const files = [{ path: "CONTEXT.md", text: "# T.\n\n## Language\n" }];

		expect(languageKeep({ files, project: "# Mine.\n\n## Language\n" })).toBe(
			files,
		);
		expect(languageKeep({ files, project: "# Mine.\n" })).toBe(files);
	});

	it("lets an upgrade drop the Template's ## Language without a conflict", async () => {
		const release = (
			architecture: string,
			heading: boolean,
		): TemplateFile[] => [
			{
				path: "CONTEXT.md",
				text: `# Template.\n\n## Architecture\n\n${architecture}\n${heading ? "\n## Language\n" : ""}`,
			},
			{ path: "package.json", text: releaseManifest },
		];
		const contexts: Record<string, TemplateFile[]> = {
			"3.0.0": release("old", true),
			"4.0.0": release("new", false),
		};
		using folder = repoCreate({
			".template.json": '{ "release": "3.0.0", "description": "Invoices." }\n',
			"CONTEXT.md": `# Invoices.\n\n## Architecture\n\nold\n\n${language}`,
			"package.json": manifest,
		});
		const app = folder.path;

		expect(
			await templateUpgradeRun({
				appDirectory: app,
				to: "4.0.0",
				...runCapture(),
				tools: { fetch: (v) => contexts[v] ?? [], finish: () => {} },
			}),
		).toBe(0);
		expect(readFileSync(join(app, "CONTEXT.md"), "utf8")).toBe(
			`# Invoices.\n\n## Architecture\n\nnew\n\n${language}`,
		);
	});
});

describe("secretKeep", () => {
	it("puts the Project's AUTHN_SECRET into a rendered .env.development only", () => {
		const files = [
			{ path: ".env.development", text: "A=1\nAUTHN_SECRET=template\nB=2\n" },
			{ path: ".env.test", text: "AUTHN_SECRET=template\n" },
		];

		expect(secretKeep({ files, project: "A=1\nAUTHN_SECRET=mine\n" })).toEqual([
			{ path: ".env.development", text: "A=1\nAUTHN_SECRET=mine\nB=2\n" },
			{ path: ".env.test", text: "AUTHN_SECRET=template\n" },
		]);
		expect(secretKeep({ files, project: "A=1\n" })).toEqual(files);
	});
});
