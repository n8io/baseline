import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The files this test reads, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./process-run.ts", "./template-render-process.ts"], {
	query: "?raw",
});

// The exported processRun declaration, from `export const processRun` to its closing `;`, with
// whitespace collapsed so formatting alone never counts as a difference.
const processRunRead = (file: string): string => {
	const text = readFileSync(new URL(file, import.meta.url), "utf8");
	const start = text.indexOf("export const processRun");
	const end = text.indexOf('?? "";', start);
	if (start === -1 || end === -1) {
		throw new Error(`${file} has no exported processRun declaration`);
	}
	return text
		.slice(start, end + '?? "";'.length)
		.replace(/\s+/g, " ")
		.trim();
};

describe("template-render-process", () => {
	it("keeps the same processRun as process-run.ts", () => {
		expect(processRunRead("./template-render-process.ts")).toBe(
			processRunRead("./process-run.ts"),
		);
	});
});
