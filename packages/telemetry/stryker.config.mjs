import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: [
		"src/**/*.ts",
		"!src/**/*.test.ts",
		// Test code: programs the tests spawn, which no mutant run can cover.
		"!src/telemetry-test-fixtures/**",
	],
};
