import { defineConfig, mergeConfig } from "vitest/config";
import { vitestShared } from "./vitest.shared.ts";

export default mergeConfig(
	vitestShared,
	defineConfig({
		test: {
			// The second-context fixture's tests run inside a rendered app, never here.
			exclude: ["test/render/second-context/**"],
			// Pulls the pinned Redis image once, so the lifetime test never waits on a pull.
			globalSetup: ["test/redis/redis-image-pull.ts"],
			include: ["test/**/*.test.ts"],
		},
	}),
);
