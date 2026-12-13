// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Compares the quality floors at the head of a pull request with the base branch's: every count in
// quality-ratchet.json, every Stryker `break` threshold, and the number of suppression comments may only
// go down. The ratchet test compares counts with the file the pull request itself can edit; this does not.
import { type QualityMetrics, qualityMetrics } from "./quality-metrics.ts";

export type QualityBaseSide = {
	// Counts of each suppression comment across tracked source files.
	suppressions: Record<string, number>;
	// The `break` threshold of each Stryker config, by path.
	strykerBreaks: Record<string, number>;
	ratchet: Record<string, QualityMetrics>;
};

export const qualityBaseCompare = ({
	base,
	head,
}: {
	base: QualityBaseSide;
	head: QualityBaseSide;
}): string[] => [
	...Object.entries(base.ratchet).flatMap(([scope, was]) =>
		qualityMetrics
			.filter((metric) => (head.ratchet[scope]?.[metric] ?? 0) > was[metric])
			.map(
				(metric) =>
					`quality-ratchet.json ${scope} ${metric} was raised from ${was[metric]} to ${head.ratchet[scope]?.[metric] ?? 0}; fix the code instead`,
			),
	),
	...Object.entries(base.strykerBreaks)
		.filter(([path, was]) => (head.strykerBreaks[path] ?? 0) < was)
		.map(
			([path, was]) =>
				`${path}: Stryker break went from ${was} to ${head.strykerBreaks[path] ?? "none"}; add tests instead`,
		),
	...Object.entries(head.suppressions)
		.filter(([name, now]) => now > (base.suppressions[name] ?? 0))
		.map(
			([name, now]) =>
				`${name} comments went from ${base.suppressions[name] ?? 0} to ${now}; fix the code instead of suppressing it`,
		),
];
