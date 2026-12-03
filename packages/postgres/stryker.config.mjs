import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: [
		"src/postgres-database.ts",
		"src/postgres-keyset.ts",
		"src/postgres-keyset-value.ts",
		"src/postgres-pool.ts",
		"src/postgres-transaction-run.ts",
		"src/postgres-error-is-unique-violation.ts",
		"src/postgres-unique-violation.ts",
		"!src/**/*.test.ts",
	],
	vitest: { configFile: "vitest.mutation.config.ts" },
};
