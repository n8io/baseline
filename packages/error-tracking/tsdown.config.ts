import { defineConfig } from "tsdown";

export default defineConfig({
	dts: true,
	entry: {
		index: "src/index.ts",
		sentry: "src/sentry.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "node",
});
