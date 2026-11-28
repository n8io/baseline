import { defineConfig } from "tsdown";

// Builds for no platform: the hook runs in browsers and in a server render.
export default defineConfig({
	dts: true,
	entry: {
		index: "src/index.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "neutral",
});
