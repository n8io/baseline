// Test helper: what the generators write into a rendered Project that has every piece, as
// `context-create billing` then `model-create billing invoice-line` do.
import { existsSync, mkdtempDisposableSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contextFilesCreate } from "./context-create.ts";
import { modelFilesCreate } from "./model-create-build.ts";
import { templateWithoutPieces } from "./model-create-options.ts";
import {
	filesRead,
	filesWrite,
	templateFilesRender,
} from "./template-render-tree.ts";

const appRoot = new URL("../", import.meta.url);
const contextsUrl = new URL("src/contexts/", appRoot);

// The Template itself: foo is its only context. A Project has no foo for the generators to copy.
export const prSizeGeneratedPathsTemplateIs =
	existsSync(contextsUrl) &&
	readdirSync(contextsUrl)
		.filter((name) => !name.startsWith("."))
		.join() === "foo";

// The files they add under the context and the UI.
export const prSizeGeneratedPaths = (): string[] => {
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
