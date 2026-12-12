import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentHookStop } from "./agent-hook-stop.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./agent-hook-stop.ts"], { query: "?raw" });

describe("agentHookStop", () => {
	it("lets a stop through when nothing changed", () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-hook-stop-"));
		execFileSync("git", ["init", "-q"], { cwd: dir });
		expect(agentHookStop(dir)).toBe("");
	});
});
