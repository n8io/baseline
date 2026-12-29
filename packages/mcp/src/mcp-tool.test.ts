import { describe, expect, expectTypeOf, it } from "vitest";
import type { McpTool, McpToolAccess, McpToolPolicy } from "./index.ts";

describe("MCP tool types", () => {
	it("keeps a tool read-only or write and nothing else", () => {
		const tool: McpTool = {
			access: "read",
			annotations: {
				openWorldHint: false,
				readOnlyHint: true,
			},
			description: "Finds a foo",
			inputSchema: { type: "object" },
			name: "fooFind",
			operation: {
				bodyMedia: "application/json",
				bodyWhole: false,
				method: "QUERY",
				path: "/api/v1/foos",
				query: [],
			},
		};
		expectTypeOf(tool.access).toEqualTypeOf<McpToolAccess>();
		expectTypeOf<McpToolAccess>().toEqualTypeOf<"read" | "write">();
		expect(tool.name).toBe("fooFind");
	});

	it("opts writes in by operationId only", () => {
		const policy: McpToolPolicy = { writes: ["fooCreate"] };
		expectTypeOf(policy.writes).toEqualTypeOf<readonly string[]>();
		expect(policy.writes).toEqual(["fooCreate"]);
	});
});
