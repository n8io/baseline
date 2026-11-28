import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/**/*.ts", "!src/**/*.test.ts"],
	vitest: { configFile: "vitest.mutation.config.ts" },
};
