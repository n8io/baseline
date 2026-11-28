import { defineConfig } from "tsdown";

const shared = {
	dts: true,
	fixedExtension: false,
	format: "esm",
} as const;

// The browser entry runs in browsers, so it builds for no platform, like sdk.
export default defineConfig([
	{ ...shared, entry: ["src/index.ts"], platform: "node" },
	{ ...shared, entry: ["src/browser.ts"], platform: "neutral" },
]);
