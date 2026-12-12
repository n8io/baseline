import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentHookFormat } from "../scripts/agent-hook-format.ts";
import { agentHookInputParse } from "../scripts/agent-hook-input-parse.ts";
import { agentHookStop } from "../scripts/agent-hook-stop.ts";
import { agentHookSummaryWrite } from "../scripts/agent-hook-summary-write.ts";

const root = join(import.meta.dirname, "..");

describe("agent hook scripts", () => {
	it("reads the edited file and the stop flag from the hook payload", () => {
		expect(
			agentHookInputParse(
				JSON.stringify({
					stop_hook_active: true,
					tool_input: { file_path: "a.ts" },
				}),
			),
		).toEqual({ filePath: "a.ts", stopHookActive: true });
		expect(agentHookInputParse("")).toEqual({
			filePath: null,
			stopHookActive: false,
		});
	});

	it("keeps the failing lines of a failed run", () => {
		const out = ["noise", "FAIL foo.test.ts > does a thing", "more noise"].join(
			"\n",
		);
		const summary = agentHookSummaryWrite(out);
		expect(summary).toContain("FAIL foo.test.ts > does a thing");
		expect(summary).not.toContain("noise");
	});

	it("is silent when Biome passes and reports what it could not fix", () => {
		const run = (status: number) => () => ({
			status,
			stderr: "",
			stdout: "noDebugger",
		});
		expect(agentHookFormat({ filePath: "a.ts", root, run: run(0) })).toBe("");
		const message = agentHookFormat({ filePath: "a.ts", root, run: run(1) });
		expect(message).toContain("could not fix");
		expect(message).toContain("noDebugger");
	});

	it("lets a stop through when nothing changed", () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-hook-stop-"));
		execFileSync("git", ["init", "-q"], { cwd: dir });
		expect(agentHookStop(dir)).toBe("");
	});
});
