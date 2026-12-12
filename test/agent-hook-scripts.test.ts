import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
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

	it("is silent for a formatted file and reports an unfixable lint error", () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-hook-"));
		const good = join(dir, "good.ts");
		writeFileSync(good, "export const a = 1;\n");
		expect(agentHookFormat(root, good)).toBe("");
		const bad = join(dir, "bad.ts");
		writeFileSync(bad, "debugger;\nexport const b = 1;\n");
		expect(agentHookFormat(root, bad)).toContain("could not fix");
	});

	it("lets a stop through when nothing changed", () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-hook-stop-"));
		execFileSync("git", ["init", "-q"], { cwd: dir });
		expect(agentHookStop(dir)).toBe("");
	});
});
