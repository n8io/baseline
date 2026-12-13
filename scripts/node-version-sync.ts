// Derives everything else from .node-version, so a Node bump is one edit to it plus
// `pnpm node-version-sync` and `pnpm install`: `engines.node` (">=<major>") in the root, every
// Package and the Template, the `@types/node` major in the root and the Template, "Node <major>"
// in Markdown, the Template's own apps/app/.node-version (which Projects inherit), and the digest
// pin of each Node Docker image. test/node-version.test.ts fails when any of them drifts.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { enginesPattern } from "./engines-pattern.ts";
import { enginesRewrite } from "./engines-rewrite.ts";
import { manifestsList } from "./manifests-list.ts";
import { nodeImagesSync } from "./node-images-sync.ts";
import { nodeMajorRead } from "./node-major-read.ts";
import { nodeProseFiles } from "./node-prose-files.ts";
import { nodeProseRewrite } from "./node-prose-rewrite.ts";
import { nodeTypesRewrite } from "./node-types-rewrite.ts";
import { templateNodeVersion } from "./template-node-version.ts";

export const nodeVersionSync = async (root: string): Promise<void> => {
	const major = nodeMajorRead(root);
	const source = readFileSync(join(root, ".node-version"), "utf8");
	if (readFileSync(join(root, templateNodeVersion), "utf8") !== source) {
		writeFileSync(join(root, templateNodeVersion), source);
	}
	for (const file of manifestsList(root)) {
		const path = join(root, file);
		const text = readFileSync(path, "utf8");
		if (!enginesPattern.test(text)) {
			throw new Error(`${file} has no engines.node to write`);
		}
		const next = nodeTypesRewrite(enginesRewrite(text, major), major);
		if (next !== text) writeFileSync(path, next);
	}
	for (const file of nodeProseFiles(root)) {
		const path = join(root, file);
		const text = readFileSync(path, "utf8");
		const next = nodeProseRewrite(text, major);
		if (next !== text) writeFileSync(path, next);
	}
	await nodeImagesSync(root, major);
};

if (import.meta.main) {
	await nodeVersionSync(resolve(import.meta.dirname, ".."));
}
