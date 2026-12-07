import { describe, expect, it } from "vitest";
import {
	apiCheckReadsAsQueries,
	apiCheckReadsSortAsList,
} from "./api-check-reads.ts";

describe("apiCheckReadsAsQueries", () => {
	const limit = { in: "query", name: "limit", schema: { type: "integer" } };
	const sort = {
		in: "query",
		name: "sort",
		required: true,
		schema: { type: "string" },
	};
	const fooId = { in: "path", name: "fooId", required: true };

	it("reads a GET with query parameters as a QUERY whose body holds them", () => {
		expect(
			apiCheckReadsAsQueries({
				info: { title: "app" },
				openapi: "3.1.0",
				paths: {
					"/foos": {
						get: { operationId: "fooList", parameters: [limit, sort] },
						post: { operationId: "fooCreate" },
					},
					"/foos/{fooId}/bars": {
						get: { operationId: "barList", parameters: [fooId, limit] },
					},
				},
			}),
		).toStrictEqual({
			info: { title: "app" },
			openapi: "3.2.0",
			paths: {
				"/foos": {
					post: { operationId: "fooCreate" },
					query: {
						operationId: "fooList",
						requestBody: {
							content: {
								"application/json": {
									schema: {
										properties: {
											limit: { type: "integer" },
											sort: { type: "string" },
										},
										required: ["sort"],
										type: "object",
									},
								},
							},
							required: true,
						},
					},
				},
				"/foos/{fooId}/bars": {
					query: {
						operationId: "barList",
						parameters: [fooId],
						requestBody: {
							content: {
								"application/json": {
									schema: {
										properties: { limit: { type: "integer" } },
										required: [],
										type: "object",
									},
								},
							},
							required: true,
						},
					},
				},
			},
		});
	});

	it.each([
		["a GET without query parameters", { get: { parameters: [fooId] } }],
		["a GET without parameters", { get: { operationId: "fooGet" } }],
		["a path with no GET", { post: { parameters: [limit] } }],
		[
			"a path that already has a QUERY",
			{ get: { parameters: [limit] }, query: { operationId: "fooList" } },
		],
		["a null path item", null],
	])("leaves %s alone", (_, item) => {
		expect(apiCheckReadsAsQueries({ paths: { "/foos": item } })).toStrictEqual({
			openapi: "3.2.0",
			paths: { "/foos": item },
		});
	});

	it("reads a document without paths as one with none", () => {
		expect(apiCheckReadsAsQueries({})).toStrictEqual({
			openapi: "3.2.0",
			paths: {},
		});
	});
});

describe("apiCheckReadsSortAsList", () => {
	const oldSort = {
		default: "-createdAt",
		description: "The order",
		enum: ["createdAt", "-createdAt", "name", "-name"],
		type: "string",
	};

	it("reads a body's sort of one enum string as the array of one it became", () => {
		expect(
			apiCheckReadsSortAsList({
				components: {
					schemas: {
						FooListBody: {
							properties: { limit: { type: "integer" }, sort: oldSort },
							type: "object",
						},
					},
				},
				openapi: "3.2.0",
			}),
		).toStrictEqual({
			components: {
				schemas: {
					FooListBody: {
						properties: {
							limit: { type: "integer" },
							sort: {
								default: ["-createdAt"],
								description: "The order",
								items: {
									enum: ["createdAt", "-createdAt", "name", "-name"],
									type: "string",
								},
								maxItems: 1,
								minItems: 1,
								type: "array",
							},
						},
						type: "object",
					},
				},
			},
			openapi: "3.2.0",
		});
	});

	it("reads one inline in a QUERY's body too, with no default", () => {
		const { default: _default, description: _description, ...bare } = oldSort;
		const document = (sort: unknown) => ({
			paths: {
				"/foos": {
					query: {
						requestBody: {
							content: {
								"application/json": {
									schema: { properties: { sort }, type: "object" },
								},
							},
						},
					},
				},
			},
		});

		expect(apiCheckReadsSortAsList(document(bare))).toStrictEqual(
			document({
				items: { enum: bare.enum, type: "string" },
				maxItems: 1,
				minItems: 1,
				type: "array",
			}),
		);
	});

	it.each([
		[
			"a sort that is already an array",
			{ items: { type: "string" }, type: "array" },
		],
		["a sort that is a string with no enum", { type: "string" }],
		["a property of another name", undefined],
	])("leaves %s alone", (_name, sort) => {
		const document = {
			properties: {
				other: oldSort,
				...(sort === undefined ? {} : { sort }),
			},
			tags: [{ name: "foo" }],
		};

		expect(apiCheckReadsSortAsList(document)).toStrictEqual(document);
	});
});
