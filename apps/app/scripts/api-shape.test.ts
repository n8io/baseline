import { describe, expect, it } from "vitest";
import { type ApiShapeDocument, apiShapeProblems } from "./api-shape.ts";

const body = { content: { "application/json": {} }, required: true };
const patchBody = {
	content: { "application/merge-patch+json": {} },
	required: true,
};

const documentCreate = (
	paths: NonNullable<ApiShapeDocument["paths"]>,
): ApiShapeDocument => ({ paths });

describe("apiShapeProblems", () => {
	it("passes a set of routes that follows every rule", () => {
		const document = documentCreate({
			"/foos": {
				// A path item's own fields are not operations.
				additionalOperations: {},
				"x-owner": "foo",
				description: "Foos",
				parameters: [],
				post: { requestBody: body },
				query: { requestBody: body },
				servers: [],
				summary: "Foos",
			},
			"/foos/{fooId}": {
				$ref: "#/components/pathItems/Foo",
				delete: {
					parameters: [
						{ in: "path", name: "fooId" },
						{ in: "header", name: "If-Match" },
					],
				},
				get: {},
				patch: { requestBody: patchBody },
				put: { requestBody: body },
			},
			"/foos/{fooId}/archive": { post: {} },
		});

		expect(apiShapeProblems(document)).toEqual([]);
	});

	it.each([
		["head", {}, "the method is not GET, QUERY, POST, PUT, PATCH or DELETE"],
		[
			"get",
			{ requestBody: body },
			"a GET or DELETE takes no request body; a read with input is a QUERY",
		],
		[
			"delete",
			{ requestBody: body },
			"a GET or DELETE takes no request body; a read with input is a QUERY",
		],
		[
			"patch",
			{ requestBody: body },
			"a PATCH body is a JSON Merge Patch: declare it as `application/merge-patch+json`",
		],
		["put", {}, "a PUT, PATCH or QUERY needs a request body"],
		["patch", {}, "a PUT, PATCH or QUERY needs a request body"],
		["query", {}, "a PUT, PATCH or QUERY needs a request body"],
		[
			"post",
			{ requestBody: { content: {} } },
			"set `required: true` on the request body, or a request without one skips validation",
		],
		[
			"query",
			{ requestBody: { required: false } },
			"set `required: true` on the request body, or a request without one skips validation",
		],
	])("reports a %s that breaks its rule", (method, operation, problem) => {
		const document = documentCreate({ "/foos": { [method]: operation } });

		expect(apiShapeProblems(document)).toEqual([
			`${method.toUpperCase()} /foos: ${problem}`,
		]);
	});

	it.each(["delete", "get", "patch", "post", "put", "query"])(
		"reports a query parameter on a %s",
		(method) => {
			const document = documentCreate({
				"/foos": {
					[method]: {
						parameters: [
							{ in: "header", name: "If-Match" },
							{ in: "query", name: "limit" },
						],
						...(["delete", "get"].includes(method)
							? {}
							: { requestBody: method === "patch" ? patchBody : body }),
					},
				},
			});

			expect(apiShapeProblems(document)).toEqual([
				`${method.toUpperCase()} /foos: query parameter limit: no route declares one; a read's input is a QUERY's body, which the router also takes from a GET's query string, and a write's input is its body`,
			]);
		},
	);

	it("reports a POST to one resource", () => {
		const document = documentCreate({
			"/foos/{fooId}": { post: { requestBody: body } },
		});

		expect(apiShapeProblems(document)).toEqual([
			"POST /foos/{fooId}: a POST never targets one resource: PATCH changes it, PUT replaces it, and a business verb is POST /<things>/{<thing>Id}/<verb>",
		]);
	});

	it("reports every problem of every operation, and none for a document with no paths", () => {
		const document = documentCreate({
			"/foos": {
				get: { parameters: [{ in: "query", name: "a" }], requestBody: body },
				trace: {},
			},
		});

		expect(apiShapeProblems(document)).toEqual([
			"GET /foos: query parameter a: no route declares one; a read's input is a QUERY's body, which the router also takes from a GET's query string, and a write's input is its body",
			"GET /foos: a GET or DELETE takes no request body; a read with input is a QUERY",
			"TRACE /foos: the method is not GET, QUERY, POST, PUT, PATCH or DELETE",
		]);
		expect(apiShapeProblems({})).toEqual([]);
	});
});
