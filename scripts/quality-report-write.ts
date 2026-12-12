import { qualityComplexityCategory } from "./quality-complexity-category.ts";
import type { QualityMeasure } from "./quality-measure.ts";
import { qualityMetrics } from "./quality-metrics.ts";

const top = 10;
// Markdown for the nightly job summary and the `tech-debt` issue: the counts per scope, then the ten
// most complex functions and the ten longest copied blocks, so an agent can pick cleanup work from them.
export const qualityReportWrite = (measure: QualityMeasure): string => {
	const scopes = Object.keys(measure.counts).sort();
	const complexity = measure.diagnostics
		.filter((d) => d.category === qualityComplexityCategory)
		.map((d) => ({
			path: d.path,
			score: Number(/complexity of (\d+)/.exec(d.message)?.[1] ?? 0),
		}))
		.sort((a, b) => b.score - a.score)
		.slice(0, top);
	const clones = [...measure.clones]
		.sort((a, b) => b.lines - a.lines)
		.slice(0, top);
	return [
		"## Counts",
		"",
		`| scope | ${qualityMetrics.join(" | ")} | duplicated % |`,
		`| --- | ${qualityMetrics.map(() => "---:").join(" | ")} | ---: |`,
		...scopes.map(
			(scope) =>
				`| ${scope} | ${qualityMetrics.map((m) => measure.counts[scope]?.[m] ?? 0).join(" | ")} | ${(measure.duplicationPercent[scope] ?? 0).toFixed(2)} |`,
		),
		"",
		`## Top ${top} complex functions (cognitive complexity)`,
		"",
		...complexity.map((c) => `- ${c.score}: \`${c.path}\``),
		"",
		`## Top ${top} duplicated blocks`,
		"",
		...clones.map((c) => `- ${c.lines} lines: \`${c.one}\` and \`${c.other}\``),
		"",
		"Lower a count, then run `pnpm quality:write` so `quality-ratchet.json` follows it down.",
		"",
	].join("\n");
};
