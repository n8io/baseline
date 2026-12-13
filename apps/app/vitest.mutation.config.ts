import { configDefaults, defineConfig } from "vitest/config";
import { unitEnv } from "./test/unit-env.ts";

// Stryker runs the context tests only, as vitest.config.ts's `unit-contexts` project does: they reach the
// Model, Use case and Rule code through the context's interface on memory adapters and need no Docker.
export default defineConfig({
	test: {
		env: unitEnv,
		exclude: [
			...configDefaults.exclude,
			"**/.stryker-tmp/**",
			"src/**/*.{flipt,postgres,redis}.test.ts",
		],
		expect: { requireAssertions: true },
		globalSetup: ["test/unit-env-global-setup.ts"],
		include: ["src/contexts/**/*.test.{ts,tsx}"],
		isolate: false,
		setupFiles: ["varlock/auto-load", "test/unit-quiet-setup.ts"],
	},
});
