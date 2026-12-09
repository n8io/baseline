import { defineConfig } from "tsdown";

// The server adapter runs only in Node.
export default defineConfig({
	dts: true,
	entry: {
		flipt: "src/flipt.ts",
		"launch-darkly": "src/launch-darkly.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "node",
});
