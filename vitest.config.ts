import { defineConfig, mergeConfig } from "vitest/config";
import { vitestShared } from "./vitest.shared.ts";

export default mergeConfig(
	vitestShared,
	defineConfig({
		test: {
			// A developer's git config (commit.gpgsign) must not reach the temp repos tests commit in (#1152).
			env: { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
			// The second-context fixture's tests run inside a rendered app, never here.
			exclude: ["test/render/second-context/**"],
			// Pulls the pinned Redis image and starts the lifetime container, so the test never waits on either.
			globalSetup: [
				"test/redis/redis-root-setup.ts",
				"test/redis/redis-services-up-setup.ts",
			],
			include: ["test/**/*.test.ts"],
		},
	}),
);
