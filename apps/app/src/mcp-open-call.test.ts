import type { Actor } from "@n8io/baseline-authn";
import type { McpTool } from "@n8io/baseline-mcp";
import { describe, expect, it } from "vitest";
import {
	type McpOpenApi,
	McpOpenCallArgumentError,
	mcpOpenCallRun,
} from "./mcp-open-call.ts";

const actor: Actor = { id: "u1", kind: "user", scopes: [] };
const document = {
	paths: {
		"/api/v1/things": {
			post: {
				requestBody: {
					content: {
						"application/json": {
							schema: { properties: { name: {} }, type: "object" },
						},
					},
				},
			},
			query: {
				requestBody: {
					content: { "application/json": { schema: { type: "object" } } },
				},
			},
		},
		"/api/v1/things/{thingId}": {
			delete: {},
			get: { parameters: [{ in: "query", name: "expand", schema: {} }] },
		},
	},
};
const tool = (method: string, path: string): McpTool => ({
	access: "read",
	annotations: {
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false,
		readOnlyHint: true,
	},
	description: "",
	inputSchema: {},
	name: "t",
	operation: { method, path },
});

const run = async ({
	args,
	method,
	path,
	status,
}: {
	args: Record<string, unknown>;
	method: string;
	path: string;
	status?: number;
}) => {
	const calls: { actor: Actor; init: RequestInit; path: string }[] = [];
	const api: McpOpenApi = (call) => {
		calls.push(call);
		return new Response('{"ok":true}', { status: status ?? 200 });
	};
	const result = await mcpOpenCallRun({
		actor,
		api,
		args,
		document,
		tool: tool(method, path),
	});
	return { call: calls[0], result };
};

describe("mcpOpenCallRun", () => {
	it("fills the path from the arguments, encoded as one segment, and puts the rest in the query", async () => {
		const { call, result } = await run({
			args: { expand: "a b", thingId: "x/../y" },
			method: "GET",
			path: "/api/v1/things/{thingId}",
		});

		expect(call?.path).toBe("/api/v1/things/x%2F..%2Fy?expand=a+b");
		expect(call?.init.method).toBe("GET");
		expect(call?.init.body).toBeUndefined();
		expect(call?.actor).toBe(actor);
		expect(result).toEqual({ isError: false, text: '{"ok":true}' });
	});

	it("sends a body-less method's every other argument in the query", async () => {
		const { call } = await run({
			args: { thingId: "1", extra: ["a", "b"] },
			method: "DELETE",
			path: "/api/v1/things/{thingId}",
		});

		expect(call?.path).toBe("/api/v1/things/1?extra=a&extra=b");
	});

	it("sends a QUERY or POST's arguments as the JSON body in the document's media type", async () => {
		const { call } = await run({
			args: { name: "n" },
			method: "POST",
			path: "/api/v1/things",
		});

		expect(call?.path).toBe("/api/v1/things");
		expect(call?.init.body).toBe('{"name":"n"}');
		expect(call?.init.headers).toEqual({
			accept: "application/json",
			"content-type": "application/json",
		});
		const query = await run({
			args: { tag: "a" },
			method: "QUERY",
			path: "/api/v1/things",
		});
		expect(query.call?.init.body).toBe('{"tag":"a"}');
	});

	it("reports a failed operation as an error result with its text", async () => {
		const { result } = await run({
			args: { thingId: "1" },
			method: "GET",
			path: "/api/v1/things/{thingId}",
			status: 404,
		});

		expect(result.isError).toBe(true);
	});

	it("throws for a path argument that is missing or not a plain value", async () => {
		await expect(
			run({ args: {}, method: "GET", path: "/api/v1/things/{thingId}" }),
		).rejects.toThrow('the argument "thingId" is required');
		await expect(
			run({
				args: { thingId: { a: 1 } },
				method: "GET",
				path: "/api/v1/things/{thingId}",
			}),
		).rejects.toThrow(TypeError);
		for (const thingId of ["..", ".", ""]) {
			await expect(
				run({
					args: { thingId },
					method: "GET",
					path: "/api/v1/things/{thingId}",
				}),
			).rejects.toThrow(McpOpenCallArgumentError);
		}
	});

	it("asks a list tool for a small page when the client names no limit, and keeps one it names", async () => {
		const listing = { ...tool("GET", "/api/v1/things/{thingId}") };
		const withLimit = {
			...listing,
			inputSchema: { properties: { limit: { type: "integer" } } },
		};
		const paths: string[] = [];
		const api: McpOpenApi = (call) => {
			paths.push(call.path);
			return new Response("{}");
		};
		for (const args of [{ thingId: "a" }, { limit: 3, thingId: "a" }]) {
			await mcpOpenCallRun({ actor, api, args, document, tool: withLimit });
		}
		expect(paths).toEqual([
			"/api/v1/things/a?limit=20",
			"/api/v1/things/a?limit=3",
		]);
	});

	it("answers JSON without null fields", async () => {
		const result = await mcpOpenCallRun({
			actor,
			api: () => new Response('{"a":null,"b":1}'),
			args: { thingId: "a" },
			document,
			tool: tool("GET", "/api/v1/things/{thingId}"),
		});
		expect(result.text).toBe('{"b":1}');
	});
});
