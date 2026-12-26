import { describe, expect, it } from "vitest";
import { pieceCheckStopped } from "./piece-check-stopped.ts";

// Reads and runs no file of the app, only its import.

describe("pieceCheckStopped", () => {
	it("names the time limit when that is what stopped the check, not a crash", () => {
		const report = pieceCheckStopped([
			{ piece: "redis", timedOutSeconds: 300 },
		]);

		expect(report).toContain("redis");
		expect(report).toContain("300 s limit");
		expect(report).toContain("blames no piece");
		expect(report).not.toContain("memory");
	});

	it("names a crash or a kill otherwise, each kind on its own line", () => {
		const lines = pieceCheckStopped([
			{ piece: "redis", timedOutSeconds: 300 },
			{ piece: "ui" },
		]).split("\n");

		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain("redis");
		expect(lines[1]).toContain("ui");
		expect(lines[1]).toContain("out of memory");
	});
});
