// The Template's context code: each context's Models, Use cases and Rules. Packages share stryker.shared.mjs at
// the repo root; the Template renders into a Project on its own, so it carries its own copy of the settings.
// `break` is the floor and only goes up: a pull request that lowers it fails against the base branch.
export default {
	$schema:
		"https://raw.githubusercontent.com/stryker-mutator/stryker-js/master/packages/core/schema/stryker-schema.json",
	plugins: ["@stryker-mutator/vitest-runner"],
	testRunner: "vitest",
	vitest: { configFile: "vitest.mutation.config.ts" },
	inPlace: true,
	coverageAnalysis: "perTest",
	incremental: true,
	incrementalFile: ".stryker-incremental.json",
	reporters: ["clear-text"],
	clearTextReporter: { allowColor: false, logTests: false },
	mutate: [
		"src/contexts/*/application/*.ts",
		"src/contexts/*/domain/*.ts",
		"!src/**/*.test.ts",
	],
	thresholds: { high: 95, low: 90, break: 84 },
};
