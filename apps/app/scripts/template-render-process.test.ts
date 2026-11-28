import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The files this test reads, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./process-run.ts", "./template-render-process.ts"], {
	query: "?raw",
});

// What the two files must share: the execFileSync import line, and the exported processRun
// declaration from `export const processRun` to the next blank line at column 0 or the end of the
// file, with whitespace collapsed so formatting alone never counts as a difference.
const sharedRead = (file: string): { declaration: string; import: string } => {
	const text = readFileSync(new URL(file, import.meta.url), "utf8");
	const importLine =
		/^import \{ execFileSync \} from "node:child_process";$/m.exec(text)?.[0];
	const start = text.indexOf("export const processRun");
	const rest = start === -1 ? "" : text.slice(start);
	// The declaration ends at the first top-level statement end: a line that is exactly `;` closing it.
	const declaration = /^[\s\S]*?\n[^\n]*;\n(?=\n|$)/.exec(rest)?.[0] ?? rest;
	return {
		declaration: declaration.replace(/\s+/g, " ").trim(),
		import: importLine ?? "(no execFileSync import)",
	};
};

describe("template-render-process", () => {
	it("keeps the same execFileSync import as process-run.ts", () => {
		expect(sharedRead("./template-render-process.ts").import).toBe(
			sharedRead("./process-run.ts").import,
		);
	});

	it("keeps the same processRun as process-run.ts", () => {
		const copy = sharedRead("./template-render-process.ts").declaration;

		expect(copy).toContain("export const processRun");
		expect(copy).toBe(sharedRead("./process-run.ts").declaration);
	});
});
