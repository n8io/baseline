import { describe, expect, it } from "vitest";
import { apiCheckReadsAsQueries } from "./api-check-reads.ts";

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
