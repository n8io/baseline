import { defineConfig } from "tsdown";

// The server adapter runs only in Node.
export default defineConfig({
	dts: true,
	entry: {
		flipt: "src/flipt.ts",
		index: "src/index.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "node",
});
