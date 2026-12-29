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
		expect(tool?.operation).toEqual({
			bodyMedia: "application/json",
			bodyWhole: false,
			method: "QUERY",
			path: "/foos",
			query: [],
		});
	});

	it("says where each argument of an operation goes", () => {
		const [put] = mcpToolsCreate({
			document: {
				paths: {
					"/x/{id}": {
						put: {
							operationId: "xPut",
							parameters: [
								{ in: "path", name: "id" },
								{ in: "query", name: "dry" },
							],
							requestBody: {
								content: {
									"application/merge-patch+json": {
										schema: { type: "array" },
									},
								},
							},
						},
					},
				},
			},
			policy: { writes: ["xPut"] },
		});

		expect(put?.operation).toStrictEqual({
			bodyMedia: "application/merge-patch+json",
			bodyWhole: true,
			method: "PUT",
			path: "/x/{id}",
			query: ["dry"],
		});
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

	describe("one operation at a time", () => {
		const readMethods = ["get", "head", "query"];
		const toolOf = (
			operation: Record<string, unknown>,
			options: { method?: string; pathItem?: Record<string, unknown> } = {},
		) => {
			const method = options.method ?? "get";
			const [tool] = mcpToolsCreate({
				document: {
					paths: {
						"/x": {
							...options.pathItem,
							[method]: { operationId: "xOp", ...operation },
						},
					},
				},
				policy: {
					writes: readMethods.includes(method) ? [] : ["xOp"],
				},
			});
			return tool;
		};

		it("lists a required query parameter and leaves an optional one out", () => {
			const tool = toolOf({
				parameters: [
					{
						in: "query",
						name: "must",
						required: true,
						schema: { type: "string" },
					},
					{
						in: "query",
						name: "may",
						required: false,
						schema: { type: "string" },
					},
					{ in: "query", name: "bare", schema: { type: "string" } },
				],
			});

			expect(tool?.inputSchema["required"]).toStrictEqual(["must"]);
			expect(Object.keys(tool?.inputSchema["properties"] ?? {})).toStrictEqual([
				"must",
				"may",
				"bare",
			]);
		});

		it("lists a path parameter as required even without the flag", () => {
			const tool = toolOf({
				parameters: [{ in: "path", name: "id", schema: { type: "string" } }],
			});

			expect(tool?.inputSchema["required"]).toStrictEqual(["id"]);
		});

		it("takes parameters from the path item and the operation, path item first", () => {
			const tool = toolOf(
				{ parameters: [{ in: "query", name: "own", required: true }] },
				{
					pathItem: {
						parameters: [{ in: "query", name: "shared", required: true }],
					},
				},
			);

			expect(tool?.inputSchema["required"]).toStrictEqual(["shared", "own"]);
		});

		it("ignores a path item key that is not an operation", () => {
			const tool = toolOf(
				{},
				{ pathItem: { description: "Many", summary: "Many", servers: [] } },
			);

			expect(tool?.name).toBe("xOp");
		});

		it("carries a parameter's description and nothing else when it has none", () => {
			const tool = toolOf({
				parameters: [
					{
						description: "How many",
						in: "query",
						name: "n",
						schema: { type: "integer" },
					},
					{ in: "query", name: "m", schema: { type: "integer" } },
					{
						description: 5,
						in: "query",
						name: "o",
						schema: { type: "integer" },
					},
				],
			});

			expect(tool?.inputSchema["properties"]).toStrictEqual({
				m: { type: "integer" },
				n: { description: "How many", type: "integer" },
				o: { type: "integer" },
			});
		});

		it("makes a parameter with no schema an empty schema", () => {
			const tool = toolOf({ parameters: [{ in: "query", name: "n" }] });

			expect(tool?.inputSchema["properties"]).toStrictEqual({ n: {} });
		});

		it("has no properties and no required for an operation with no input", () => {
			expect(toolOf({})?.inputSchema).toStrictEqual({
				additionalProperties: false,
				properties: {},
				type: "object",
			});
		});

		const body = (required: unknown, schema: unknown = { type: "string" }) => ({
			requestBody: { content: { "application/json": { schema } }, required },
		});

		it("requires a body that is not an object only when the body is required", () => {
			expect(toolOf(body(true), { method: "post" })?.inputSchema).toStrictEqual(
				{
					additionalProperties: false,
					properties: { body: { type: "string" } },
					required: ["body"],
					type: "object",
				},
			);
			expect(
				toolOf(body(false), { method: "post" })?.inputSchema["required"],
			).toBeUndefined();
			expect(
				toolOf(body("yes"), { method: "post" })?.inputSchema["required"],
			).toBeUndefined();
		});

		it("requires nothing for a required body that has no content", () => {
			const tool = toolOf(
				{ requestBody: { required: true } },
				{ method: "post" },
			);

			expect(tool?.inputSchema).toStrictEqual({
				additionalProperties: false,
				properties: {},
				type: "object",
			});
		});

		it("takes the first media type that holds an object", () => {
			const tool = toolOf(
				{
					requestBody: {
						content: {
							"text/plain": "not an object",
							"application/json": { schema: { type: "integer" } },
						},
					},
				},
				{ method: "post" },
			);

			expect(tool?.inputSchema["properties"]).toStrictEqual({
				body: { type: "integer" },
			});
		});

		it("keeps only the string names in a body's required list, after the parameters", () => {
			const tool = toolOf(
				{
					parameters: [{ in: "query", name: "q", required: true }],
					requestBody: {
						content: {
							"application/json": {
								schema: {
									properties: { a: {}, b: {} },
									required: ["a", 5, null, "b"],
									type: "object",
								},
							},
						},
					},
				},
				{ method: "post" },
			);

			expect(tool?.inputSchema["required"]).toStrictEqual(["q", "a", "b"]);
		});

		const jsonBody = (schema: unknown) => ({
			content: { "application/json": { schema } },
		});

		it("keeps header and cookie parameters out of the input", () => {
			const tool = toolOf(
				{
					parameters: [
						{ in: "header", name: "If-Match", required: true },
						{ in: "cookie", name: "session", required: true },
						{ in: "query", name: "q", required: true },
					],
				},
				{ method: "post" },
			);

			expect(Object.keys(tool?.inputSchema["properties"] ?? {})).toStrictEqual([
				"q",
			]);
			expect(tool?.inputSchema["required"]).toStrictEqual(["q"]);
		});

		it("lists each required name once", () => {
			const tool = toolOf(
				{
					parameters: [{ in: "query", name: "id", required: true }],
					requestBody: jsonBody({
						properties: { a: {} },
						required: ["a", "a"],
						type: "object",
					}),
				},
				{ method: "post" },
			);

			expect(tool?.inputSchema["required"]).toStrictEqual(["id", "a"]);
		});

		it("takes a JSON body over a multipart one listed first", () => {
			const tool = toolOf(
				{
					requestBody: {
						content: {
							"multipart/form-data": {
								schema: { properties: { file: {} }, type: "object" },
							},
							"application/json": {
								schema: { properties: { name: {} }, type: "object" },
							},
						},
					},
				},
				{ method: "post" },
			);

			expect(tool?.operation.bodyMedia).toBe("application/json");
			expect(Object.keys(tool?.inputSchema["properties"] ?? {})).toStrictEqual([
				"name",
			]);
		});

		it("accepts a parameter named like an Object prototype key", () => {
			const tool = toolOf(
				{
					parameters: [{ in: "query", name: "toString" }],
					requestBody: jsonBody({ properties: { a: {} }, type: "object" }),
				},
				{ method: "post" },
			);

			expect(Object.keys(tool?.inputSchema["properties"] ?? {})).toStrictEqual([
				"toString",
				"a",
			]);
		});

		it("names the operation's description, summary first, skipping an empty one", () => {
			expect(
				toolOf({ description: "Long", summary: "Short" })?.description,
			).toBe("Short");
			expect(toolOf({ description: "Long", summary: "" })?.description).toBe(
				"Long",
			);
			expect(toolOf({ description: "Long", summary: 3 })?.description).toBe(
				"Long",
			);
			expect(toolOf({ description: "", summary: "" })?.description).toBe("xOp");
			expect(toolOf({})?.description).toBe("xOp");
		});

		it("marks each write method by what it does", () => {
			const hints = (method: string) => {
				const { destructiveHint, idempotentHint } =
					toolOf({}, { method })?.annotations ?? {};
				return { destructiveHint, idempotentHint };
			};

			expect(hints("delete")).toStrictEqual({
				destructiveHint: true,
				idempotentHint: true,
			});
			expect(hints("put")).toStrictEqual({
				destructiveHint: false,
				idempotentHint: true,
			});
			expect(hints("patch")).toStrictEqual({
				destructiveHint: false,
				idempotentHint: false,
			});
			expect(hints("post")).toStrictEqual({
				destructiveHint: false,
				idempotentHint: false,
			});
		});

		it("makes head and query reads and the four writes writes", () => {
			const access = (method: string) => toolOf({}, { method })?.access;

			expect(["head", "query", "get"].map(access)).toStrictEqual([
				"read",
				"read",
				"read",
			]);
			expect(["delete", "patch", "post", "put"].map(access)).toStrictEqual([
				"write",
				"write",
				"write",
				"write",
			]);
		});

		it("gives a get, head or delete no body input, though its operation has a JSON requestBody", () => {
			const requestBody = {
				content: {
					"application/json": {
						schema: {
							properties: { name: { type: "string" } },
							type: "object",
						},
					},
				},
				required: true,
			};
			const fieldsOf = (method: string) =>
				Object.keys(
					toolOf({ requestBody }, { method })?.inputSchema["properties"] ?? {},
				);

			expect(["get", "head", "delete"].map(fieldsOf)).toStrictEqual([
				[],
				[],
				[],
			]);
			expect(fieldsOf("post")).toStrictEqual(["name"]);
		});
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

describe("mcpToolsCreate names and bodies (#1378)", () => {
	it("refuses a path parameter and a query parameter with the same name", () => {
		expect(() =>
			mcpToolsCreate({
				document: {
					paths: {
						"/x/{id}": {
							get: {
								operationId: "xGet",
								parameters: [
									{ in: "path", name: "id" },
									{ in: "query", name: "id" },
								],
							},
						},
					},
				},
			}),
		).toThrow(/"id" as both a path and a query parameter/);
	});

	it("exposes no body input for a body that is not JSON, and says none is sent", () => {
		const [put] = mcpToolsCreate({
			document: {
				paths: {
					"/x": {
						put: {
							operationId: "xPut",
							requestBody: {
								content: { "text/plain": { schema: { type: "string" } } },
								required: true,
							},
						},
					},
				},
			},
			policy: { writes: ["xPut"] },
		});

		expect(put?.inputSchema).toStrictEqual({
			additionalProperties: false,
			properties: {},
			type: "object",
		});
		expect(put?.operation).toMatchObject({ bodyMedia: null, bodyWhole: false });
	});

	it("refuses a query parameter named like the whole body", () => {
		expect(() =>
			mcpToolsCreate({
				document: {
					paths: {
						"/x": {
							post: {
								operationId: "xPost",
								parameters: [{ in: "query", name: "body" }],
								requestBody: {
									content: {
										"application/json": { schema: { type: "string" } },
									},
								},
							},
						},
					},
				},
				policy: { writes: ["xPost"] },
			}),
		).toThrow(/has "body" as both a parameter and a body field/);
	});

	it("offers no body input for an OPTIONS operation, as for GET", () => {
		const [options] = mcpToolsCreate({
			document: {
				paths: {
					"/x": {
						options: {
							operationId: "xOptions",
							requestBody: {
								content: {
									"application/json": {
										schema: {
											properties: { a: { type: "string" } },
											type: "object",
										},
									},
								},
							},
						},
					},
				},
			},
		});

		expect(options?.inputSchema["properties"]).toStrictEqual({});
		expect(options?.operation).toMatchObject({ bodyMedia: null });
	});

	it("exposes an OPTIONS operation as a read tool, as the CLI does", () => {
		const [options] = mcpToolsCreate({
			document: {
				paths: { "/x": { options: { operationId: "xOptions" } } },
			},
		});

		expect(options).toMatchObject({
			access: "read",
			annotations: { readOnlyHint: true },
			name: "xOptions",
			operation: { method: "OPTIONS" },
		});
	});
});
