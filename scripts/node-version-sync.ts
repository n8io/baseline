// Writes `engines.node` (">=<major>") from .node-version into the root package.json, every
// Package and the Template, and copies it to the Template's own apps/app/.node-version (which
// Projects inherit), so a Node bump is one edit to .node-version plus
// `pnpm node-version-sync`. test/node-version.test.ts fails when any of them drifts.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { enginesPattern } from "./engines-pattern.ts";
import { enginesRewrite } from "./engines-rewrite.ts";
import { manifestsList } from "./manifests-list.ts";
import { nodeMajorRead } from "./node-major-read.ts";
import { templateNodeVersion } from "./template-node-version.ts";

export const nodeVersionSync = (root: string): void => {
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
		const next = enginesRewrite(text, major);
		if (next !== text) writeFileSync(path, next);
	}
};

if (import.meta.main) {
	nodeVersionSync(resolve(import.meta.dirname, ".."));
}
