import { describe, expect, it } from "vitest";
import { type CliDocument, cliCommandsRead } from "./cli-commands-read.ts";
import { cliTestDocument } from "./cli-test-app.ts";

const operationDocument = (operation: Record<string, unknown>) => ({
	paths: { "/api/v1/foos": { post: operation } },
});

describe("cliCommandsRead", () => {
	it("names each command <tag> <rest of operationId> in kebab-case", () => {
		expect(
			cliCommandsRead(cliTestDocument).map(
				({ group, name, operationId }) => `${operationId}: ${group} ${name}`,
			),
		).toEqual([
			"fooList: foo list",
			"fooCreate: foo create",
			"fooGet: foo get",
			"fooUpdate: foo update",
			"invoiceLineCustomerAssign: invoice-line customer-assign",
		]);
	});

	it("reads a field's allowed values, default and description from its schema", () => {
		const list = cliCommandsRead(cliTestDocument).find(
			(command) => command.operationId === "fooList",
		);
		expect(
			list?.fields.filter(({ name }) => ["count", "sort"].includes(name)),
		).toEqual([
			{
				default: false,
				description: "Count every match",
				flag: "count",
				in: "query",
				kind: "boolean",
				name: "count",
				required: false,
			},
			{
				choices: ["createdAt", "-createdAt", "name", "-name"],
				default: "-createdAt",
				description: "The order of the page",
				flag: "sort",
				in: "query",
				kind: "string",
				name: "sort",
				required: false,
			},
		]);
		const nullableEnum = cliCommandsRead({
			components: {
				schemas: { Order: { enum: ["up", "down"], type: "string" } },
			},
			...operationDocument({
				operationId: "fooCreate",
				parameters: [
					{
						in: "query",
						name: "level",
						schema: {
							anyOf: [{ enum: [1, 2], type: "integer" }, { type: "null" }],
						},
					},
					{
						in: "query",
						name: "tags",
						schema: {
							anyOf: [
								{ items: { enum: ["a", "b"], type: "string" }, type: "array" },
								{ type: "null" },
							],
						},
					},
					{
						in: "query",
						name: "order",
						schema: {
							$ref: "#/components/schemas/Order",
							default: "up",
							description: "Beside the $ref",
						},
					},
				],
				tags: ["foo"],
			}),
		})[0]?.fields;
		expect(
			nullableEnum?.map((field) => ({
				choices: field.choices,
				default: field.default,
				description: field.description,
				itemKind: field.itemKind,
				kind: field.kind,
			})),
		).toEqual([
			{
				choices: ["1", "2"],
				default: undefined,
				description: undefined,
				itemKind: undefined,
				kind: "number",
			},
			{
				choices: ["a", "b"],
				default: undefined,
				description: undefined,
				itemKind: "string",
				kind: "array",
			},
			{
				choices: ["up", "down"],
				default: "up",
				description: "Beside the $ref",
				itemKind: undefined,
				kind: "string",
			},
		]);
	});

	it("reads body fields through $ref, with their kind and whether they are required", () => {
		const create = cliCommandsRead(cliTestDocument).find(
			(command) => command.operationId === "fooCreate",
		);
		expect(create).toMatchObject({ body: true, query: false });
		expect(create?.fields).toEqual([
			{
				flag: "draft",
				in: "body",
				kind: "boolean",
				name: "draft",
				required: false,
			},
			{
				flag: "name",
				in: "body",
				kind: "string",
				name: "name",
				required: true,
			},
			{
				flag: "size",
				in: "body",
				kind: "number",
				name: "size",
				required: false,
			},
			{
				flag: "tags",
				in: "body",
				itemKind: "string",
				kind: "array",
				name: "tags",
				required: false,
			},
		]);
	});

	it("puts path fields first, in path order, including the path item's own", () => {
		const [, , get, update, assign] = cliCommandsRead(cliTestDocument);
		expect(
			update?.fields.map(({ in: where, name }) => `${where} ${name}`),
		).toEqual([
			"path id",
			"query dry",
			"header If-Match",
			"body ids",
			"body note",
		]);
		expect(get?.fields.map(({ name }) => name)).toEqual(["id"]);
		expect(assign?.fields.map(({ name }) => name)).toEqual([
			"invoiceLineId",
			"customerId",
		]);
	});

	it("refuses an operation without one tag that its operationId starts with", () => {
		for (const operation of [
			{ operationId: "fooCreate" },
			{ operationId: "fooCreate", tags: ["foo", "bar"] },
			{ operationId: "barCreate", tags: ["foo"] },
			{ operationId: "foolCreate", tags: ["foo"] },
		]) {
			expect(() => cliCommandsRead(operationDocument(operation))).toThrow(
				"cliCreate: document POST /api/v1/foos needs one tag and an operationId that starts with it",
			);
		}
	});

	it("matches a tag as text, not as a pattern", () => {
		for (const [tag, operationId] of [
			["a.b", "axbCreate"],
			["(a", "barCreate"],
		]) {
			expect(() =>
				cliCommandsRead(operationDocument({ operationId, tags: [tag] })),
			).toThrow(TypeError);
		}
	});

	it("refuses a field whose flag starts with no-, which would negate another", () => {
		for (const name of ["noCache", "no_show"]) {
			expect(() => parameterField({ name })).toThrow(
				/cliCreate: document fooCreate .*--no-/,
			);
		}
	});

	it("refuses a field the CLI keeps for itself or two fields with one flag", () => {
		const body = (properties: Record<string, unknown>) => ({
			operationId: "fooCreate",
			requestBody: {
				content: { "application/json": { schema: { properties } } },
			},
			tags: ["foo"],
		});
		expect(() =>
			cliCommandsRead(operationDocument(body({ url: { type: "string" } }))),
		).toThrow("both --url, or one that the CLI keeps for itself");
		expect(() =>
			cliCommandsRead(operationDocument(body({ env: { type: "string" } }))),
		).toThrow("both --env, or one that the CLI keeps for itself");
		expect(() =>
			cliCommandsRead(
				operationDocument(body({ a_b: { type: "string" }, aB: {} })),
			),
		).toThrow("both --a-b");
		expect(() =>
			cliCommandsRead(
				operationDocument(
					body({ address1: { type: "string" }, address_1: {} }),
				),
			),
		).toThrow("both store under address1");
		expect(() =>
			cliCommandsRead(
				operationDocument(body({ "a.b": { type: "string" }, "a-.b": {} })),
			),
		).toThrow("both store under a.b");
		expect(() =>
			cliCommandsRead(
				operationDocument(body({ "token x": { type: "string" } })),
			),
		).toThrow("can read as a single flag");
		expect(() =>
			cliCommandsRead(
				operationDocument(
					body(Object.fromEntries([["data_", { type: "string" }]])),
				),
			),
		).toThrow("can read as a single flag");
		expect(() =>
			cliCommandsRead(operationDocument(body({ _id: { type: "string" } }))),
		).toThrow("can read as a single flag");
	});
});

describe("cliCommandsRead field kinds", () => {
	it("reads a nullable anyOf as its one type, a string enum as text and an array's items", () => {
		const update = cliCommandsRead(cliTestDocument).find(
			(command) => command.operationId === "fooUpdate",
		);
		expect(
			update?.fields.map(({ itemKind, kind, name }) => ({
				itemKind,
				kind,
				name,
			})),
		).toEqual([
			{ itemKind: undefined, kind: "string", name: "id" },
			{ itemKind: undefined, kind: "boolean", name: "dry" },
			{ itemKind: undefined, kind: "string", name: "If-Match" },
			{ itemKind: "number", kind: "array", name: "ids" },
			{ itemKind: undefined, kind: "string", name: "note" },
		]);
	});
});

describe("cliCommandsRead refusals", () => {
	it("refuses a command the CLI keeps for itself and a cookie parameter", () => {
		expect(() =>
			cliCommandsRead(
				operationDocument({ operationId: "loginGet", tags: ["login"] }),
			),
		).toThrow('would be the command "login get"');
		expect(() =>
			cliCommandsRead(
				operationDocument({
					operationId: "fooCreate",
					parameters: [{ in: "cookie", name: "x-tenant" }],
					tags: ["foo"],
				}),
			),
		).toThrow(
			new TypeError(
				"cliCreate: document fooCreate has a cookie parameter, x-tenant; the CLI sends only path, query, header and body fields",
			),
		);
	});
});

// One query parameter on a fooCreate operation, read back as its field.
const parameterField = (
	parameter: Record<string, unknown>,
	components: Record<string, unknown> = {},
) =>
	cliCommandsRead({
		components: { schemas: components },
		...operationDocument({
			operationId: "fooCreate",
			parameters: [{ in: "query", name: "level", ...parameter }],
			tags: ["foo"],
		}),
	})[0]?.fields[0];

describe("cliCommandsRead header parameters", () => {
	it("reads a header parameter as a header field named for the header", () => {
		expect(
			parameterField({
				in: "header",
				name: "If-Match",
				schema: { type: "string" },
			}),
		).toMatchObject({ flag: "if-match", in: "header", name: "If-Match" });
	});
});

describe("cliCommandsRead methods", () => {
	it("reads every HTTP method's operation, in a fixed order, and skips a path item that is null", () => {
		const operation = (operationId: string) => ({ operationId, tags: ["foo"] });
		expect(
			cliCommandsRead({
				paths: {
					"/api/v1/empty": null,
					"/api/v1/foos": {
						delete: operation("fooDelete"),
						get: operation("fooGet"),
						head: operation("fooHead"),
						options: operation("fooOptions"),
						patch: operation("fooPatch"),
						post: operation("fooPost"),
						put: operation("fooPut"),
						query: operation("fooQuery"),
						trace: operation("fooTrace"),
					},
				},
			}).map(({ name }) => name),
		).toEqual([
			"delete",
			"get",
			"head",
			"options",
			"patch",
			"post",
			"put",
			"query",
		]);
	});

	it("reads an operation's missing summary and description as empty text", () => {
		expect(
			cliCommandsRead(
				operationDocument({ operationId: "fooCreate", tags: ["foo"] }),
			)[0],
		).toMatchObject({ description: "", summary: "" });
	});
});

describe("cliCommandsRead schemas", () => {
	it("reads a schema with only an enum as text when every value is text, else as JSON", () => {
		expect(parameterField({ schema: { enum: ["a", "b"] } })).toStrictEqual({
			choices: ["a", "b"],
			flag: "level",
			in: "query",
			kind: "string",
			name: "level",
			required: false,
		});
		expect(parameterField({ schema: { enum: ["a", 1] } })?.kind).toBe("json");
	});

	it("reads a number, a oneOf nullable, and a schema of two types as JSON", () => {
		expect(parameterField({ schema: { type: "number" } })?.kind).toBe("number");
		expect(
			parameterField({
				schema: {
					oneOf: [{ enum: ["a", null], type: "string" }, { type: "null" }],
				},
			}),
		).toMatchObject({ choices: ["a"], kind: "string" });
		expect(
			parameterField({ schema: { type: ["string", "integer"] } })?.kind,
		).toBe("json");
	});

	it("lists no values for a boolean, and reads a query parameter without a schema as JSON", () => {
		expect(
			parameterField({ schema: { enum: [true, false], type: "boolean" } }),
		).toStrictEqual({
			flag: "level",
			in: "query",
			kind: "boolean",
			name: "level",
			required: false,
		});
		expect(parameterField({})?.kind).toBe("json");
	});

	it("takes the default and description from the $ref when the schema beside it has none", () => {
		expect(
			parameterField(
				{
					description: "",
					schema: { $ref: "#/components/schemas/Level", description: "" },
				},
				{
					Level: {
						default: "low",
						description: "From the ref",
						type: "string",
					},
				},
			),
		).toMatchObject({ default: "low", description: "From the ref" });
		expect(
			parameterField({ schema: { default: "", type: "string" } })?.default,
		).toBe("");
	});

	it("follows an escaped $ref through any depth, and refuses a cycle or a dangling one", () => {
		expect(
			parameterField(
				{ schema: { $ref: "#/components/schemas/a~1b~0c" } },
				{ "a/b~c": { type: "integer" } },
			)?.kind,
		).toBe("number");
		const chain = Object.fromEntries([
			...Array.from({ length: 30 }, (_, hop) => [
				`S${hop + 1}`,
				{ $ref: `#/components/schemas/S${hop + 2}` },
			]),
			["S31", { type: "integer" }],
		]);
		expect(
			parameterField({ schema: { $ref: "#/components/schemas/S1" } }, chain)
				?.kind,
		).toBe("number");
		expect(() =>
			parameterField(
				{ schema: { $ref: "#/components/schemas/Loop" } },
				{ Loop: { $ref: "#/components/schemas/Loop" } },
			),
		).toThrow(
			'cliCreate: document: $ref "#/components/schemas/Loop" is a cycle',
		);
		expect(() => parameterField({ schema: { $ref: "#/nope" } })).toThrow(
			'cliCreate: document: $ref "#/nope" points at nothing',
		);
	});

	it("gives a body with no JSON type no flags", () => {
		const [command] = cliCommandsRead(
			operationDocument({
				operationId: "fooCreate",
				requestBody: {
					content: { "text/plain": { schema: { properties: { a: {} } } } },
				},
				tags: ["foo"],
			}),
		);
		expect(command).toMatchObject({ body: true, fields: [] });
	});

	it("reads a path parameter without a schema as text", () => {
		expect(
			cliCommandsRead({
				paths: {
					"/api/v1/foos/{id}": {
						get: {
							operationId: "fooGet",
							parameters: [{ in: "path", name: "id", required: true }],
							tags: ["foo"],
						},
					},
				},
			})[0]?.fields,
		).toStrictEqual([
			{ flag: "id", in: "path", kind: "string", name: "id", required: true },
		]);
	});
});

describe("cliCommandsRead reserved names", () => {
	it("refuses every flag the CLI keeps, a help command, an empty tag, and a path and query field that share a name", () => {
		for (const flag of ["data", "env", "help", "token", "url"]) {
			expect(() => parameterField({ name: flag })).toThrow(
				`both --${flag}, or one that the CLI keeps for itself`,
			);
		}
		expect(() =>
			cliCommandsRead(
				operationDocument({ operationId: "helpGet", tags: ["help"] }),
			),
		).toThrow('would be the command "help get"');
		expect(() =>
			cliCommandsRead(
				operationDocument({ operationId: "fooHelp", tags: ["foo"] }),
			),
		).toThrow('would be the command "foo help"');
		expect(() =>
			cliCommandsRead(operationDocument({ operationId: "Create", tags: [""] })),
		).toThrow("needs one tag");
		expect(() =>
			cliCommandsRead({
				paths: {
					"/api/v1/foos/{id}": {
						get: {
							operationId: "fooGet",
							parameters: [
								{ in: "path", name: "id", required: true },
								{ in: "query", name: "id" },
							],
							tags: ["foo"],
						},
					},
				},
			}),
		).toThrow("both --id");
	});
});

describe("cliCommandsRead body methods", () => {
	const withBody = (method: string): CliDocument => ({
		paths: {
			"/api/v1/foos": {
				[method]: {
					operationId: "fooRun",
					requestBody: {
						content: {
							"application/json": {
								schema: {
									properties: { name: { type: "string" } },
									type: "object",
								},
							},
						},
					},
					tags: ["foo"],
				},
			},
		},
	});

	it("gives a get, head, options or delete no body and no body fields, though it has a JSON requestBody", () => {
		for (const method of ["get", "head", "options", "delete"]) {
			const [command] = cliCommandsRead(withBody(method));
			expect(command?.body).toBe(false);
			expect(
				command?.fields.filter(({ in: place }) => place === "body"),
			).toEqual([]);
		}
	});

	it("keeps the body of a post, the case the CLI already sends", () => {
		const [command] = cliCommandsRead(withBody("post"));
		expect(command?.body).toBe(true);
		expect(command?.fields.map(({ name }) => name)).toEqual(["name"]);
	});
});
