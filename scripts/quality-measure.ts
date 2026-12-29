// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Counts the four numbers that may only go down, per scope (each Package, the Template, scripts, test, site):
// type casts, Biome warnings, functions over the complexity limit, and duplicated lines. No network, a few seconds.
// Usage: node scripts/quality-measure.ts   (prints the counts as quality-ratchet.json)
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type QualityDiagnostic,
	qualityBiomeRun,
} from "./quality-biome-run.ts";
import { qualityDuplicationRun } from "./quality-duplication-run.ts";
import type { QualityMetrics } from "./quality-metrics.ts";

// Biome's category for a function over the cognitive-complexity limit.
const complexityCategory = "lint/complexity/noExcessiveCognitiveComplexity";

const scopesRead = (root: string): string[] => [
	...readdirSync(join(root, "packages")).map((dir) => `packages/${dir}`),
	"apps/app",
	"scripts",
	"site",
	"test",
	"other",
];

const countsOf = (
	diagnostics: QualityDiagnostic[],
): Omit<QualityMetrics, "duplicatedLines"> => ({
	casts: diagnostics.filter((d) => d.category === "plugin").length,
	complexity: diagnostics.filter((d) => d.category === complexityCategory)
		.length,
	warnings: diagnostics.filter(
		(d) => d.category !== "plugin" && d.category !== complexityCategory,
	).length,
});

export const qualityMeasure = async (
	root: string,
): Promise<Record<string, QualityMetrics>> => {
	const scopes = scopesRead(root);
	const [diagnostics, duplications] = await Promise.all([
		qualityBiomeRun(root),
		Promise.all(
			scopes.map((scope) =>
				scope === "other" ? 0 : qualityDuplicationRun({ root, scope }),
			),
		),
	]);
	return Object.fromEntries(
		scopes.map((scope, index) => [
			scope,
			{
				...countsOf(diagnostics.filter((d) => d.scope === scope)),
				duplicatedLines: duplications[index] ?? 0,
			},
		]),
	);
};

if (import.meta.main) {
	const root = fileURLToPath(new URL("..", import.meta.url));
	console.log(JSON.stringify(await qualityMeasure(root), null, "\t"));
}
