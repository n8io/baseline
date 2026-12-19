import { expect, it } from "vitest";
import { mcpSchemaCompact } from "./mcp-schema-compact.ts";

it("drops what only validates or decorates and keeps what builds a call", () => {
	expect(
		mcpSchemaCompact({
			default: 50,
			description: "How many. More text here.",
			maximum: 100,
			minimum: 1,
			pattern: "^x$",
			title: "Limit",
			type: "integer",
		}),
	).toEqual({
		description: "How many.",
		maximum: 100,
		minimum: 1,
		type: "integer",
	});
});

it("keeps a property that is named like a dropped keyword", () => {
	expect(
		mcpSchemaCompact({
			properties: { default: { type: "string" }, title: { type: "string" } },
			type: "object",
		}),
	).toEqual({
		properties: { default: { type: "string" }, title: { type: "string" } },
		type: "object",
	});
});

it("compacts nested items and enums", () => {
	expect(
		mcpSchemaCompact({
			items: { enum: ["a", "b"], maxLength: 5, type: "string" },
			maxItems: 3,
			type: "array",
		}),
	).toEqual({ items: { enum: ["a", "b"], type: "string" }, type: "array" });
});
