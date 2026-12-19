import { describe, expect, it } from "vitest";
import { mcpToolsCreate } from "./index.ts";

const document = {
	components: {
		parameters: {
			FooId: {
				in: "path",
				name: "fooId",
				required: true,
				schema: { type: "string" },
			},
		},
		schemas: {
			FooCreateBody: {
				properties: { name: { type: "string" } },
				required: ["name"],
				type: "object",
			},
			ListBody: {
				properties: {
					limit: { type: "integer" },
					tag: { $ref: "#/components/schemas/Tag" },
				},
				type: "object",
			},
			Tag: { enum: ["a", "b"], type: "string" },
		},
	},
	paths: {
		"/foos": {
			post: {
				operationId: "fooCreate",
				requestBody: {
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/FooCreateBody" },
						},
					},
					required: true,
				},
				summary: "Create one foo",
			},
			query: {
				operationId: "fooList",
				requestBody: {
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ListBody" },
						},
					},
				},
				summary: "List foos",
			},
		},
		"/foos/{fooId}": {
			delete: {
				operationId: "fooDelete",
				parameters: [{ $ref: "#/components/parameters/FooId" }],
			},
			get: {
				description: "Reads a foo",
				operationId: "fooGet",
				parameters: [{ $ref: "#/components/parameters/FooId" }],
			},
		},
	},
};

describe("mcpToolsCreate", () => {
	it("makes every read a tool and no write by default, sorted by name", () => {
		const tools = mcpToolsCreate({ document });
		expect(tools.map((tool) => [tool.name, tool.access])).toEqual([
			["fooGet", "read"],
			["fooList", "read"],
		]);
	});

	it("opts a write in by operationId", () => {
		const tools = mcpToolsCreate({
			document,
			policy: { writes: ["fooCreate"] },
		});
		expect(tools.map((tool) => tool.name)).toEqual([
			"fooCreate",
			"fooGet",
			"fooList",
		]);
		expect(tools[0]?.access).toBe("write");
	});

	it("names the wrapped operation", () => {
		const tool = mcpToolsCreate({ document }).find((t) => t.name === "fooList");
		expect(tool?.operation).toEqual({ method: "QUERY", path: "/foos" });
	});

	it("merges parameters and inlines refs into one input schema", () => {
		const tools = mcpToolsCreate({ document });
		expect(tools.find((t) => t.name === "fooGet")).toMatchObject({
			description: "Reads a foo",
			inputSchema: {
				additionalProperties: false,
				properties: { fooId: { type: "string" } },
				required: ["fooId"],
				type: "object",
			},
		});
		expect(tools.find((t) => t.name === "fooList")?.inputSchema).toEqual({
			additionalProperties: false,
			properties: {
				limit: { type: "integer" },
				tag: { enum: ["a", "b"], type: "string" },
			},
			type: "object",
		});
	});

	it("carries a body's required fields", () => {
		const [tool] = mcpToolsCreate({
			document,
			policy: { writes: ["fooCreate"] },
		});
		expect(tool?.inputSchema["required"]).toEqual(["name"]);
	});

	it("refuses a writes entry that is not a write operation", () => {
		expect(() =>
			mcpToolsCreate({ document, policy: { writes: ["fooGet"] } }),
		).toThrow(/mcpToolsCreate: writes lists "fooGet"/);
	});

	it("refuses an operation with no operationId", () => {
		expect(() =>
			mcpToolsCreate({ document: { paths: { "/x": { get: {} } } } }),
		).toThrow(/mcpToolsCreate: \/x has an operation with no operationId/);
	});

	it("refuses a missing paths object", () => {
		expect(() => mcpToolsCreate({ document: {} })).toThrow(
			/document.paths must be an object/,
		);
	});

	it("refuses a duplicate operationId", () => {
		expect(() =>
			mcpToolsCreate({
				document: {
					paths: {
						"/x": { get: { operationId: "a" }, head: { operationId: "a" } },
					},
				},
			}),
		).toThrow(/operationId "a" is used twice/);
	});

	it("refuses a cyclic, dangling or remote $ref", () => {
		const withSchema = (schema: unknown) => ({
			components: {
				schemas: { Loop: { items: { $ref: "#/components/schemas/Loop" } } },
			},
			paths: {
				"/x": {
					query: {
						operationId: "xQuery",
						requestBody: { content: { "application/json": { schema } } },
					},
				},
			},
		});
		expect(() =>
			mcpToolsCreate({
				document: withSchema({ $ref: "#/components/schemas/Loop" }),
			}),
		).toThrow(/is a cycle/);
		expect(() =>
			mcpToolsCreate({ document: withSchema({ $ref: "#/nope" }) }),
		).toThrow(/points at nothing/);
		expect(() =>
			mcpToolsCreate({ document: withSchema({ $ref: "http://x/y" }) }),
		).toThrow(/must start with "#\/"/);
	});

	it("refuses a parameter and a body field with one name", () => {
		expect(() =>
			mcpToolsCreate({
				document: {
					paths: {
						"/x/{id}": {
							query: {
								operationId: "xQuery",
								parameters: [
									{ in: "path", name: "id", schema: { type: "string" } },
								],
								requestBody: {
									content: {
										"application/json": {
											schema: { properties: { id: {} }, type: "object" },
										},
									},
								},
							},
						},
					},
				},
			}),
		).toThrow(/"id" as both a parameter and a body field/);
	});

	it("puts a body that is not an object under body", () => {
		const [tool] = mcpToolsCreate({
			document: {
				paths: {
					"/x": {
						query: {
							operationId: "xQuery",
							requestBody: {
								content: {
									"application/json": {
										schema: { items: { type: "string" }, type: "array" },
									},
								},
								required: true,
							},
						},
					},
				},
			},
		});
		expect(tool?.inputSchema).toEqual({
			additionalProperties: false,
			properties: { body: { items: { type: "string" }, type: "array" } },
			required: ["body"],
			type: "object",
		});
	});

	it("annotates a read as read-only and a closed world", () => {
		const tool = mcpToolsCreate({ document }).find((t) => t.name === "fooGet");
		expect(tool?.annotations).toEqual({
			openWorldHint: false,
			readOnlyHint: true,
		});
	});

	it("marks only a delete destructive and a put or delete idempotent", () => {
		const writes = ["fooCreate", "fooDelete"];
		const tools = mcpToolsCreate({ document, policy: { writes } });
		expect(tools.find((t) => t.name === "fooCreate")?.annotations).toEqual({
			destructiveHint: false,
			idempotentHint: false,
			openWorldHint: false,
			readOnlyHint: false,
		});
		expect(
			tools.find((t) => t.name === "fooDelete")?.annotations,
		).toMatchObject({
			destructiveHint: true,
			idempotentHint: true,
			readOnlyHint: false,
		});
	});

	it("refuses an operationId that is not a valid MCP tool name", () => {
		expect(() =>
			mcpToolsCreate({
				document: { paths: { "/x": { get: { operationId: "get x" } } } },
			}),
		).toThrow(
			/operationId must be 1 to 128 characters of A-Z a-z 0-9 _ - \. , found "get x"/,
		);
	});
});

describe("mcpToolsCreate budget", () => {
	it("keeps a description to its first sentence and a schema to what builds a call", () => {
		const [tool] = mcpToolsCreate({
			document: {
				paths: {
					"/foos": {
						get: {
							description: "Long text. More.",
							operationId: "fooList",
							parameters: [
								{
									description: "Page size. Max 100.",
									in: "query",
									name: "limit",
									schema: { default: 50, maximum: 100, type: "integer" },
								},
							],
							summary: "List foos. Newest first.",
						},
					},
				},
			},
		});
		expect(tool?.description).toBe("List foos.");
		expect(tool?.inputSchema["properties"]).toEqual({
			limit: { description: "Page size.", maximum: 100, type: "integer" },
		});
	});
});
