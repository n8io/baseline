import { defineConfig } from "tsdown";

export default defineConfig({
	dts: true,
	entry: [
		"src/index.ts",
		"src/register.ts",
		"src/telemetry-feature-flag.ts",
		"src/telemetry-span.ts",
		"src/telemetry-span-server.ts",
	],
	fixedExtension: false,
	format: "esm",
	platform: "node",
});
