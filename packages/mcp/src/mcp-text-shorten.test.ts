import { expect, it } from "vitest";
import { mcpTextShorten } from "./mcp-text-shorten.ts";

it("keeps the first sentence only", () => {
	expect(
		mcpTextShorten({ max: 100, text: "Get one foo. Returns 404 when none." }),
	).toBe("Get one foo.");
});

it("cuts a long sentence with an ellipsis within the limit", () => {
	const out = mcpTextShorten({ max: 10, text: "a".repeat(50) });
	expect(out).toBe(`${"a".repeat(9)}…`);
	expect(out).toHaveLength(10);
});

it("keeps a short text whole", () => {
	expect(mcpTextShorten({ max: 10, text: "Get foo" })).toBe("Get foo");
});
