import { describe, expect, it } from "vitest";
import { mcpSchemaIsObject } from "./mcp-schema-is-object.ts";
import { mcpSchemaResolve } from "./mcp-schema-resolve.ts";

const document = {
	components: {
		schemas: {
			"a/b": { type: "string" },
			"c~d": { type: "integer" },
			Item: { type: "number" },
			Nested: { items: { $ref: "#/components/schemas/Item" }, type: "array" },
		},
	},
};

describe("mcpSchemaResolve", () => {
	it("resolves a reference inside an array and keeps it an array", () => {
		const resolved = mcpSchemaResolve(document, [
			{ $ref: "#/components/schemas/Item" },
			"text",
			3,
		]);

		expect(Array.isArray(resolved)).toBe(true);
		expect(resolved).toStrictEqual([{ type: "number" }, "text", 3]);
	});

	it("resolves references in the target too", () => {
		expect(
			mcpSchemaResolve(document, { $ref: "#/components/schemas/Nested" }),
		).toStrictEqual({ items: { type: "number" }, type: "array" });
	});

	it("reads ~1 as a slash and ~0 as a tilde in a pointer", () => {
		expect(
			mcpSchemaResolve(document, { $ref: "#/components/schemas/a~1b" }),
		).toStrictEqual({ type: "string" });
		expect(
			mcpSchemaResolve(document, { $ref: "#/components/schemas/c~0d" }),
		).toStrictEqual({ type: "integer" });
	});

	it("resolves the same reference twice side by side, which is no cycle", () => {
		expect(
			mcpSchemaResolve(document, {
				one: { $ref: "#/components/schemas/Item" },
				two: { $ref: "#/components/schemas/Item" },
			}),
		).toStrictEqual({ one: { type: "number" }, two: { type: "number" } });
	});

	it("refuses a pointer through a value that is not an object", () => {
		expect(() =>
			mcpSchemaResolve(document, { $ref: "#/components/schemas/Item/type/x" }),
		).toThrow(
			'mcpSchemaResolve: $ref "#/components/schemas/Item/type/x" points at nothing',
		);
	});
});

describe("mcpSchemaIsObject", () => {
	it("is true only for a plain object", () => {
		expect(mcpSchemaIsObject({})).toBe(true);
		expect(mcpSchemaIsObject({ a: 1 })).toBe(true);
		expect(mcpSchemaIsObject(null)).toBe(false);
		expect(mcpSchemaIsObject([])).toBe(false);
		expect(mcpSchemaIsObject("text")).toBe(false);
		expect(mcpSchemaIsObject(4)).toBe(false);
		expect(mcpSchemaIsObject(undefined)).toBe(false);
	});
});
