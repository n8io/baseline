import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) =>
	readFileSync(join(root, ".github/workflows", file), "utf8");

describe("ci-recover.yml never reruns a failed run", () => {
	const recover = read("ci-recover.yml");

	it("writes the failed job names to the job summary and reruns nothing", () => {
		const step =
			/- if: env\.ATTEMPT == '1'\n {8}run: \|\n((?: {10}.*\n)+)/.exec(
				recover,
			)?.[1] ?? "";
		expect(step).toContain("$GITHUB_STEP_SUMMARY");
		expect(recover).not.toContain("gh run rerun");
		expect(recover).not.toContain("--label flake");
	});

	it("keeps the permissions it had", () => {
		expect(recover).toContain(
			"\npermissions:\n  actions: write\n  contents: read\n  issues: write\n\njobs:",
		);
	});
});
