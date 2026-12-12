import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// AGENTS.md and every file it imports with `@<path>.md` alone on a line load on every task, so
// together they have one budget. docs/agents/harness.md "Context budget".
const root = new URL("../", import.meta.url);
const alwaysOnMaxBytes = 6000;
const bytesPerToken = 4;

const fileRead = (path: string) => readFileSync(new URL(path, root), "utf8");

const importsRead = (text: string): string[] =>
	[...text.matchAll(/^@(\S+\.md)$/gm)].map(([, path = ""]) => path);

describe("always-on agent context", () => {
	it("holds AGENTS.md and its @ imports to the budget, and reports the token estimate", () => {
		const paths = ["AGENTS.md", ...importsRead(fileRead("AGENTS.md"))];
		const bytes = paths
			.map((path) => new TextEncoder().encode(fileRead(path)).length)
			.reduce((sum, size) => sum + size, 0);
		const tokens = Math.ceil(bytes / bytesPerToken);
		console.info(
			`always-on context: ${paths.join(" + ")} = ${bytes} bytes, about ${tokens} tokens (cap ${alwaysOnMaxBytes} bytes)`,
		);
		expect(
			bytes,
			`${paths.join(" + ")} is ${bytes} bytes, about ${tokens} tokens; the cap is ${alwaysOnMaxBytes}. Move task-specific text to docs/agents/ behind a Read when link.`,
		).toBeLessThanOrEqual(alwaysOnMaxBytes);
	});

	it("finds the glossary import", () => {
		expect(importsRead(fileRead("AGENTS.md"))).toContain("CONTEXT.md");
	});
});
