import { defineConfig, mergeConfig } from "vitest/config";
import { vitestShared } from "./vitest.shared.ts";

// The root tests that need no Docker: the Stop hook runs these, so it never waits on a container.
export default mergeConfig(
	vitestShared,
	defineConfig({
		test: {
			exclude: [
				"test/render/second-context/**",
				"test/**/*.postgres.test.ts",
				"test/**/*.redis.test.ts",
			],
			include: ["test/**/*.test.ts"],
		},
	}),
);
