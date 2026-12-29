import { describe, expect, it } from "vitest";
import {
	sharedOpenapiBodyIsSent,
	sharedOpenapiInputRead,
	sharedOpenapiOperationsRead,
	sharedOpenapiRefFollow,
} from "./shared-openapi.ts";

const document = {
	components: {
		parameters: {
			Limit: { in: "query", name: "limit" },
			Alias: { $ref: "#/components/parameters/Limit" },
		},
		pathItems: { Things: { get: { operationId: "thingList" } } },
		schemas: {
			"a/b~c": { type: "string" },
			Loop: { $ref: "#/components/schemas/Loop" },
		},
	},
};

const follow = (node: unknown) =>
	sharedOpenapiRefFollow({ caller: "read", document, node });

describe("sharedOpenapiRefFollow", () => {
	it("follows a chain of references and names each one taken", () => {
		expect(follow({ $ref: "#/components/parameters/Alias" })).toStrictEqual({
			node: { in: "query", name: "limit" },
			seen: ["#/components/parameters/Alias", "#/components/parameters/Limit"],
		});
	});

	it("reads ~1 as a slash and ~0 as a tilde, and returns any other node as it is", () => {
		expect(follow({ $ref: "#/components/schemas/a~1b~0c" }).node).toStrictEqual(
			{ type: "string" },
		);
		expect(follow("text")).toStrictEqual({ node: "text", seen: [] });
	});

	it("refuses a remote, dangling or cyclic reference, naming the caller", () => {
		expect(() => follow({ $ref: "http://x/y" })).toThrow(
			'read: $ref must start with "#/", found "http://x/y"',
		);
		expect(() => follow({ $ref: "#/nope" })).toThrow(
			'read: $ref "#/nope" points at nothing',
		);
		expect(() => follow({ $ref: "#/components/schemas/Loop" })).toThrow(
			'read: $ref "#/components/schemas/Loop" is a cycle',
		);
	});
});

describe("sharedOpenapiOperationsRead", () => {
	it("lists every method's operation in a fixed order, through a referenced path item", () => {
		const operations = sharedOpenapiOperationsRead({
			caller: "read",
			document: {
				...document,
				paths: {
					"/empty": null,
					"/things": { $ref: "#/components/pathItems/Things" },
					"/x": {
						query: {},
						put: {},
						post: {},
						patch: {},
						options: {},
						head: {},
						get: {},
						delete: {},
						summary: "x",
						trace: {},
					},
				},
			},
		});

		expect(
			operations.map(({ method, path }) => `${method} ${path}`),
		).toStrictEqual([
			"get /things",
			"delete /x",
			"get /x",
			"head /x",
			"options /x",
			"patch /x",
			"post /x",
			"put /x",
			"query /x",
		]);
		expect(operations[0]?.operation).toStrictEqual({
			operationId: "thingList",
		});
	});

	it("finds none in a document without paths", () => {
		expect(
			sharedOpenapiOperationsRead({ caller: "read", document: {} }),
		).toStrictEqual([]);
	});
});

const inputRead = ({
	method = "post",
	operation,
	pathItem,
}: {
	method?: string;
	operation: Record<string, unknown>;
	pathItem?: Record<string, unknown>;
}) =>
	sharedOpenapiInputRead({
		caller: "read",
		document,
		method,
		operation,
		pathItem: pathItem ?? {},
	});

describe("sharedOpenapiInputRead", () => {
	it("lets an operation's parameter replace the path item's one with the same in and name", () => {
		const { parameters } = inputRead({
			operation: {
				parameters: [{ in: "query", name: "limit", required: true }],
			},
			pathItem: {
				parameters: [
					{ $ref: "#/components/parameters/Alias" },
					{ in: "header", name: "limit" },
					{ in: "query", name: "dry" },
				],
			},
		});

		expect(parameters).toStrictEqual([
			{ in: "query", name: "limit", required: true },
			{ in: "header", name: "limit" },
			{ in: "query", name: "dry" },
		]);
	});

	it("picks the body's JSON type over one listed first", () => {
		const content = {
			"text/plain": { schema: { type: "string" } },
			"application/merge-patch+json": { schema: { type: "object" } },
		};

		expect(
			inputRead({ operation: { requestBody: { content, required: true } } })
				.body,
		).toStrictEqual({
			json: true,
			media: "application/merge-patch+json",
			required: true,
			schema: { type: "object" },
		});
	});

	it("picks application/json over a type listed first", () => {
		const content = { "text/plain": {}, "application/json": {} };

		expect(
			inputRead({ operation: { requestBody: { content } } }).body.media,
		).toBe("application/json");
	});

	it("takes the first type of a body with no JSON one, and none without a body", () => {
		const content = { "text/plain": {}, "text/csv": {} };

		expect(inputRead({ operation: { requestBody: { content } } }).body).toEqual(
			{ json: false, media: "text/plain", required: false },
		);
		expect(inputRead({ operation: {} }).body).toEqual({
			json: false,
			media: null,
			required: false,
		});
	});
});

describe("sharedOpenapiBodyIsSent", () => {
	it("sends a body for every method but get, head, options and delete", () => {
		expect(
			["delete", "get", "head", "options", "patch", "post", "put", "query"].map(
				(method) => sharedOpenapiBodyIsSent(method),
			),
		).toEqual([false, false, false, false, true, true, true, true]);
		expect(sharedOpenapiBodyIsSent("GET")).toBe(false);
	});

	it("reads a get's JSON requestBody as no body", () => {
		const body = sharedOpenapiInputRead({
			caller: "read",
			document: {},
			method: "get",
			operation: {
				requestBody: {
					content: { "application/json": { schema: { type: "object" } } },
				},
			},
			pathItem: {},
		}).body;
		expect(body).toEqual({
			json: false,
			media: null,
			required: false,
			schema: undefined,
		});
	});
});
