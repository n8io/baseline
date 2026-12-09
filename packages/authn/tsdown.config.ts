import { defineConfig } from "tsdown";

export default defineConfig({
	dts: true,
	entry: ["src/adapter.ts", "src/index.ts", "src/testing.ts"],
	fixedExtension: false,
	format: "esm",
	platform: "node",
});
