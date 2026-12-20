import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// An integration test that boots an entry through the preload (`--import ./src/preload.ts`) pays a
// cold boot: 2 s alone, 10 to 12 s on a 2-CPU runner with every worker busy. It carries the boot
// budget, not the 5 s default (family-classroom reported blocked-keys timing out at 5000 ms).
const preloadSpawnTests = ["apps/app/test/integration/blocked-keys.test.ts"];

describe("integration tests that boot an entry through the preload", () => {
	it.each(preloadSpawnTests)("%s runs with the boot budget", (path) => {
		const source = readFileSync(path, "utf8");

		expect(source).toContain("productionServerBootMs");
	});
});
