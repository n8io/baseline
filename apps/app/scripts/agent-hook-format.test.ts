import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentHookFormat } from "./agent-hook-format.ts";

const root = join(import.meta.dirname, "..");
const run = (status: number) => () => ({
	status,
	stderr: "",
	stdout: "noDebugger",
});

describe("agentHookFormat", () => {
	it("is silent when Biome passes", () => {
		expect(agentHookFormat({ filePath: "a.ts", root, run: run(0) })).toBe("");
	});

	it("reports what Biome could not fix", () => {
		const message = agentHookFormat({ filePath: "a.ts", root, run: run(1) });
		expect(message).toContain("could not fix");
		expect(message).toContain("noDebugger");
	});
});
