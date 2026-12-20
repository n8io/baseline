import { existsSync, mkdtempDisposableSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { contextFilesCreate } from "./context-create.ts";
import { modelFilesCreate } from "./model-create-build.ts";
import { templateWithoutPieces } from "./model-create-options.ts";
import { prSizeFileIsGenerated } from "./pr-size-file-is-generated.ts";
import { prSizeGeneratedShapes } from "./pr-size-generated.ts";
import {
	filesRead,
	filesWrite,
	templateFilesRender,
} from "./template-render-tree.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	[
		"../**",
		"../**/.*",
		"../.*/**",
		"!../.git/**",
		"!../.react-router/**",
		"!**/*.md",
	],
	{ query: "?raw" },
);

const appRoot = new URL("../", import.meta.url);
const contextsUrl = new URL("src/contexts/", appRoot);
// The Template itself: foo is its only context. A Project has no foo for the generators to copy.
const template =
	existsSync(contextsUrl) &&
	readdirSync(contextsUrl)
		.filter((name) => !name.startsWith("."))
		.join() === "foo";

// What the generators write into a rendered Project that has every piece, as `context-create billing`
// then `model-create billing invoice-line` do: the files they add under the context and the UI.
const generatedPaths = (): string[] => {
	using folder = mkdtempDisposableSync(join(tmpdir(), "pr-size-generated-"));
	const templateFull = filesRead(appRoot.pathname);
	filesWrite(
		folder.path,
		templateWithoutPieces(
			templateFilesRender(templateFull, { description: "d", name: "n" }),
			[],
		),
	);
	const shell = contextFilesCreate({
		appDirectory: folder.path,
		context: "billing",
		templateFull,
	});
	filesWrite(folder.path, shell);
	const model = modelFilesCreate({
		appDirectory: folder.path,
		context: "billing",
		model: { kebab: "invoice-line", plural: "invoice-lines" },
		templateFull,
	});
	return [...shell, ...model]
		.map((f) => f.path)
		.filter(
			(path) =>
				/^src\/(contexts\/billing|ui\/routes)\//.test(path) &&
				!path.endsWith(".md"),
		);
};

describe.runIf(template)("prSizeGeneratedShapes and the generators", () => {
	let paths: string[] = [];
	beforeAll(() => {
		paths = generatedPaths();
	});

	it("recognizes every file context-create and model-create add", () => {
		expect(
			paths.filter((path) => !prSizeFileIsGenerated({ created: true, path })),
		).toEqual([]);
	});

	it("lists no shape the generators no longer write", () => {
		expect(
			prSizeGeneratedShapes.filter(
				(shape) =>
					!paths.some((path) =>
						prSizeFileIsGenerated({ created: true, path, shape }),
					),
			),
		).toEqual([]);
	});
});

describe("prSizeFileIsGenerated", () => {
	it("takes a new Model's files, a migration and its snapshot", () => {
		expect(
			prSizeFileIsGenerated({
				created: true,
				path: "src/contexts/billing/adapters/outbound/kid-table.ts",
			}),
		).toBe(true);
		expect(
			prSizeFileIsGenerated({
				created: true,
				path: "migrations/20261220101010_billing_create/snapshot.json",
			}),
		).toBe(true);
	});

	it("leaves a hand-written file and a later edit to count", () => {
		expect(
			prSizeFileIsGenerated({
				created: true,
				path: "src/contexts/billing/application/kid-refund.ts",
			}),
		).toBe(false);
		expect(
			prSizeFileIsGenerated({
				created: false,
				path: "src/contexts/billing/adapters/outbound/kid-table.ts",
			}),
		).toBe(false);
	});
});
