import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: [
		"src/error-tracking*.ts",
		"!src/**/*.test.ts",
		"!src/index.ts",
		"!src/error-tracking.ts",
		"!src/error-tracking-logger-default.ts",
	],
};
