import { type QualityMetrics, qualityMetrics } from "./quality-metrics.ts";

const advice: Record<(typeof qualityMetrics)[number], string> = {
	casts:
		"Remove the type cast: narrow with a type guard or parse the value (a schema, `in`, `typeof`), or fix the type at its source",
	complexity:
		"Split the function: extract named steps until its cognitive complexity is back under the Biome limit",
	duplicatedLines:
		"Extract the copied code into one function both places call, or delete the copy",
	warnings: "Fix the Biome warning (run `pnpm exec biome lint <path>`)",
};

const zero: QualityMetrics = {
	casts: 0,
	complexity: 0,
	duplicatedLines: 0,
	warnings: 0,
};

// Compares today's counts with the committed floor. A count above its floor is a regression to fix in
// the code; a count below it means the floor is stale and the file must be lowered, so it only goes down.
export const qualityRatchetCompare = ({
	current,
	floor,
}: {
	current: Record<string, QualityMetrics>;
	floor: Record<string, QualityMetrics>;
}): { lowered: string[]; raised: string[] } => {
	const scopes = [
		...new Set([...Object.keys(current), ...Object.keys(floor)]),
	].sort();
	const rows = scopes.flatMap((scope) =>
		qualityMetrics.map((metric) => ({
			metric,
			now: current[scope]?.[metric] ?? zero[metric],
			scope,
			was: floor[scope]?.[metric] ?? zero[metric],
		})),
	);
	return {
		lowered: rows
			.filter((r) => r.now < r.was)
			.map((r) => `${r.scope} ${r.metric}: ${r.was} -> ${r.now}`),
		raised: rows
			.filter((r) => r.now > r.was)
			.map(
				(r) =>
					`${r.scope} ${r.metric} rose from ${r.was} to ${r.now}. Do not raise quality-ratchet.json; lower the count instead. ${advice[r.metric]}.`,
			),
	};
};
