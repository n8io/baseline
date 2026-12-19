import { describe, expect, it } from "vitest";
import { mcpOpenOperationParts } from "./mcp-open-operation.ts";

const document = {
	components: {
		parameters: { limit: { in: "query", name: "limit", schema: {} } },
	},
	paths: {
		"/things": {
			get: { parameters: [{ $ref: "#/components/parameters/limit" }] },
			post: {
				parameters: [{ in: "query", name: "dry", schema: {} }],
				requestBody: {
					content: {
						"application/json": {
							schema: { properties: { name: {} }, type: "object" },
						},
					},
				},
			},
			put: {
				requestBody: {
					content: {
						"application/merge-patch+json": { schema: { type: "array" } },
					},
				},
			},
		},
	},
};

describe("mcpOpenOperationParts", () => {
	it("follows a referenced query parameter and finds no body on a read", () => {
		expect(
			mcpOpenOperationParts({ document, method: "GET", path: "/things" }),
		).toEqual({ bodyMedia: null, bodyWhole: false, query: new Set(["limit"]) });
	});

	it("names the body's media type and takes an object body field by field", () => {
		expect(
			mcpOpenOperationParts({ document, method: "POST", path: "/things" }),
		).toEqual({
			bodyMedia: "application/json",
			bodyWhole: false,
			query: new Set(["dry"]),
		});
	});

	it("takes a body that is not an object whole, in its own media type", () => {
		expect(
			mcpOpenOperationParts({ document, method: "PUT", path: "/things" }),
		).toEqual({
			bodyMedia: "application/merge-patch+json",
			bodyWhole: true,
			query: new Set(),
		});
	});

	it("finds nothing for an operation the document lacks", () => {
		expect(
			mcpOpenOperationParts({ document, method: "GET", path: "/nope" }),
		).toEqual({ bodyMedia: null, bodyWhole: false, query: new Set() });
	});

	it("does not follow a reference to another document", () => {
		expect(
			mcpOpenOperationParts({
				document: {
					paths: {
						"/x": { get: { parameters: [{ $ref: "https://evil.example/p" }] } },
					},
				},
				method: "GET",
				path: "/x",
			}).query,
		).toEqual(new Set());
	});
});
