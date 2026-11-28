import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: [
		"src/live-hub-memory.ts",
		"src/live-hub.ts",
		"src/live-stream.ts",
		"src/live-updates-open.ts",
		"!src/**/*.test.ts",
	],
	vitest: { configFile: "vitest.mutation.config.ts" },
};
