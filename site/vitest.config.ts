import { defineConfig, mergeConfig } from "vitest/config";
import { vitestShared } from "../vitest.shared.ts";

export default mergeConfig(
	vitestShared,
	defineConfig({
		test: {
			include: [
				"examples/**/*.test.ts",
				"scripts/**/*.test.ts",
				"src/**/*.test.ts",
			],
		},
	}),
);
