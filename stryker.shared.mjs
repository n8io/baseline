// Settings every Package's stryker.config.mjs spreads; a Package adds only `mutate` (and `vitest` when
// it has a vitest.mutation.config.ts). Incremental mode re-runs only the mutants whose code or tests changed.
export const strykerShared = {
	$schema:
		"https://raw.githubusercontent.com/stryker-mutator/stryker-js/master/packages/core/schema/stryker-schema.json",
	plugins: ["@stryker-mutator/vitest-runner"],
	testRunner: "vitest",
	inPlace: true,
	coverageAnalysis: "perTest",
	incremental: true,
	incrementalFile: ".stryker-incremental.json",
	reporters: ["clear-text"],
	clearTextReporter: { allowColor: false, logTests: false },
	thresholds: { high: 95, low: 90, break: 90 },
};
