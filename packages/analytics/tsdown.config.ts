import { defineConfig } from "tsdown";

export default defineConfig({
	dts: true,
	entry: {
		index: "src/index.ts",
		openpanel: "src/openpanel.ts",
	},
	fixedExtension: false,
	format: "esm",
	platform: "node",
});
