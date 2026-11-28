import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/cache.ts", "src/cache-store-memory.ts", "!src/**/*.test.ts"],
	vitest: { configFile: "vitest.mutation.config.ts" },
};
