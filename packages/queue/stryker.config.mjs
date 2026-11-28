import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: [
		"src/queue-job-run.ts",
		"src/queue-migrate-indexes-wait.ts",
		"src/queue-slots.ts",
		"!src/**/*.test.ts",
	],
	vitest: { configFile: "vitest.mutation.config.ts" },
};
