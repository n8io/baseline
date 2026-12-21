import { expect, it } from "vitest";
import { mcpResultCompact } from "./mcp-result-compact.ts";

it("writes JSON without whitespace or null fields", () => {
	expect(
		mcpResultCompact({
			text: JSON.stringify(
				{ a: null, b: [{ c: null, d: 1 }], e: "x" },
				null,
				2,
			),
		}),
	).toBe('{"b":[{"d":1}],"e":"x"}');
});

it("cuts a result over the limit with a marker that says how to narrow it", () => {
	const out = mcpResultCompact({
		max: 20,
		text: JSON.stringify({ items: "x".repeat(100) }),
	});
	expect(out.startsWith('{"items":"xxxxxxxxxx')).toBe(true);
	expect(out).toContain("[truncated ");
	expect(out).toContain("smaller limit or the cursor");
});

it("never cuts a multi-byte character in half", () => {
	const out = mcpResultCompact({ max: 5, text: "ééééé" });
	expect(out).not.toContain("\uFFFD");
	expect(out.startsWith("éé")).toBe(true);
});

it("leaves text that is not JSON as it is when it fits", () => {
	expect(mcpResultCompact({ text: "plain" })).toBe("plain");
});

it("keeps a result at the default limit whole", () => {
	const text = JSON.stringify({ v: "x".repeat(100) });
	expect(mcpResultCompact({ text })).toBe(text);
});

it("names the way to narrow that the caller gives, not the default one", () => {
	const out = mcpResultCompact({
		max: 20,
		narrow: "this tool has no limit or cursor",
		text: JSON.stringify({ items: "x".repeat(100) }),
	});
	expect(out).toContain("this tool has no limit or cursor]");
	expect(out).not.toContain("smaller limit");
});
