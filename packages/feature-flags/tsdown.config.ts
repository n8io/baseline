import { defineConfig } from "tsdown";

// Every entry builds for no platform: the core runs on the server and in browsers, like sdk.
export default defineConfig({
	dts: true,
	entry: {
		adapter: "src/adapter.ts",
		"adapter-flipt": "src/adapter-flipt.ts",
		index: "src/index.ts",
		testing: "src/testing.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "neutral",
});
