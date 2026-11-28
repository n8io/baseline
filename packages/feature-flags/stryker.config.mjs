import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: [
		"src/**/*.ts",
		"!src/**/*.test.ts",
		"!src/**/*.contract.ts",
		"!src/**/*-test-*.ts",
		"!src/testing.ts",
	],
};
