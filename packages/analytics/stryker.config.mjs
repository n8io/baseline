import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: [
		"src/analytics*.ts",
		"!src/**/*.test.ts",
		"!src/analytics-logger-default.ts",
	],
};
