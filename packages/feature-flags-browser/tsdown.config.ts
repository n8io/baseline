import { defineConfig } from "tsdown";

// Every entry builds for no platform: it runs in browsers, and the server imports `/origins` too.
export default defineConfig({
	dts: true,
	entry: {
		flipt: "src/flipt.ts",
		"launch-darkly": "src/launch-darkly.ts",
		origins: "src/origins.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "neutral",
});
