import { defineConfig, mergeConfig } from "vitest/config";
import { vitestShared } from "./vitest.shared.ts";

export default mergeConfig(
	vitestShared,
	defineConfig({
		test: {
			// The second-context fixture's tests run inside a rendered app, never here.
			exclude: ["test/render/second-context/**"],
			// Pulls the pinned Redis image and starts the lifetime container, so the test never waits on either.
			globalSetup: ["test/redis/redis-root-setup.ts"],
			include: ["test/**/*.test.ts"],
		},
	}),
);
