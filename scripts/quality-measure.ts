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
import {
	type QualityClone,
	qualityDuplicationRun,
} from "./quality-duplication-run.ts";

export const qualityMetrics = [
	"casts",
	"complexity",
	"duplicatedLines",
	"warnings",
] as const;

export type QualityCounts = Record<(typeof qualityMetrics)[number], number>;

export type QualityMeasure = {
	clones: QualityClone[];
	counts: Record<string, QualityCounts>;
	diagnostics: QualityDiagnostic[];
	duplicationPercent: Record<string, number>;
};

const complexityCategory = "lint/complexity/noExcessiveCognitiveComplexity";

const scopesRead = (root: string): string[] => [
	...readdirSync(join(root, "packages")).map((dir) => `packages/${dir}`),
	"apps/app",
	"scripts",
	"site",
	"test",
];

const countsOf = (
	diagnostics: QualityDiagnostic[],
): Omit<QualityCounts, "duplicatedLines"> => ({
	casts: diagnostics.filter((d) => d.category === "plugin").length,
	complexity: diagnostics.filter((d) => d.category === complexityCategory)
		.length,
	warnings: diagnostics.filter(
		(d) => d.category !== "plugin" && d.category !== complexityCategory,
	).length,
});

export const qualityMeasure = async (root: string): Promise<QualityMeasure> => {
	const scopes = scopesRead(root);
	const [diagnostics, duplications] = await Promise.all([
		qualityBiomeRun(root),
		Promise.all(scopes.map((scope) => qualityDuplicationRun({ root, scope }))),
	]);
	return {
		clones: duplications.flatMap((d) => d.clones),
		counts: Object.fromEntries(
			scopes.map((scope, index) => [
				scope,
				{
					...countsOf(diagnostics.filter((d) => d.scope === scope)),
					duplicatedLines: duplications[index]?.duplicatedLines ?? 0,
				},
			]),
		),
		diagnostics,
		duplicationPercent: Object.fromEntries(
			scopes.map((scope, index) => [
				scope,
				duplications[index]?.percentage ?? 0,
			]),
		),
	};
};

if (import.meta.main) {
	const root = fileURLToPath(new URL("..", import.meta.url));
	const { counts } = await qualityMeasure(root);
	console.log(JSON.stringify(counts, null, "\t"));
}
