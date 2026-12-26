import { defineConfig } from "tsdown";

export default defineConfig({
	dts: true,
	entry: {
		index: "src/index.ts",
		sentry: "src/sentry.ts",
		"sentry-browser": "src/sentry-browser.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "node",
});
