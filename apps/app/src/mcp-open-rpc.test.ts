import type { McpTool } from "@n8io/baseline-mcp";
import { describe, expect, it } from "vitest";
import { McpOpenCallArgumentError } from "./mcp-open-call.ts";
import {
	type McpOpenServer,
	mcpOpenRpcAnswerCreate,
	mcpOpenRpcParse,
	mcpOpenRpcParseFailure,
	mcpOpenRpcProtocolVersions,
} from "./mcp-open-rpc.ts";

const fooGet: McpTool = {
	access: "read",
	description: "Get a foo",
	inputSchema: { type: "object" },
	name: "fooGet",
	operation: { method: "GET", path: "/api/v1/foos/{fooId}" },
};

const server = (call?: McpOpenServer["call"]): McpOpenServer => ({
	call: call ?? (async () => ({ isError: false, text: "{}" })),
	name: "app",
	tools: async () => [fooGet],
	version: "1.2.3",
});

const send = (message: unknown, call?: McpOpenServer["call"]) =>
	mcpOpenRpcAnswerCreate({ message, server: server(call) });
const request = (method: string, params?: unknown) => ({
	id: 7,
	jsonrpc: "2.0",
	method,
	params,
});

describe("mcpOpenRpcAnswerCreate", () => {
	it("answers initialize with the client's version when it is supported, else the newest", async () => {
		const [newest, , oldest] = mcpOpenRpcProtocolVersions;
		const asked = await send(
			request("initialize", { protocolVersion: oldest }),
		);
		const other = await send(
			request("initialize", { protocolVersion: "1999" }),
		);

		expect(asked).toEqual({
			body: {
				id: 7,
				jsonrpc: "2.0",
				result: {
					capabilities: { tools: { listChanged: false } },
					protocolVersion: oldest,
					serverInfo: { name: "app", version: "1.2.3" },
				},
			},
			status: 200,
		});
		expect(JSON.stringify(other.body)).toContain(
			`"protocolVersion":"${newest}"`,
		);
	});

	it("lists the tools without how the Template runs them", async () => {
		expect((await send(request("tools/list"))).body).toEqual({
			id: 7,
			jsonrpc: "2.0",
			result: {
				tools: [
					{
						description: "Get a foo",
						inputSchema: { type: "object" },
						name: "fooGet",
					},
				],
			},
		});
	});

	it("answers ping and takes a notification or a response with 202 and no body", async () => {
		expect((await send(request("ping"))).body).toEqual({
			id: 7,
			jsonrpc: "2.0",
			result: {},
		});
		expect(
			await send({ jsonrpc: "2.0", method: "notifications/initialized" }),
		).toEqual({ body: null, status: 202 });
		expect(await send({ id: 7, jsonrpc: "2.0", result: {} })).toEqual({
			body: null,
			status: 202,
		});
	});

	it("runs a tool and wraps its text in a result, with isError from the call", async () => {
		const answer = await send(
			request("tools/call", { arguments: { fooId: "1" }, name: "fooGet" }),
			async ({ args, tool }) => ({
				isError: true,
				text: `${tool.name} ${JSON.stringify(args)}`,
			}),
		);

		expect(answer.body).toEqual({
			id: 7,
			jsonrpc: "2.0",
			result: {
				content: [{ text: 'fooGet {"fooId":"1"}', type: "text" }],
				isError: true,
			},
		});
	});

	it("reports a TypeError from a call as a failed tool result, and hides any other error", async () => {
		const typed = await send(
			request("tools/call", { name: "fooGet" }),
			async () => {
				throw new McpOpenCallArgumentError('the argument "fooId" is required');
			},
		);
		const other = await send(
			request("tools/call", { name: "fooGet" }),
			async () => {
				throw new Error("db password is hunter2");
			},
		);

		expect(JSON.stringify(typed.body)).toContain(
			'the argument \\"fooId\\" is required',
		);
		expect(JSON.stringify(other.body)).toContain("The tool could not run.");
		expect(JSON.stringify(other.body)).not.toContain("hunter2");
	});

	it("answers an unknown tool and bad arguments with -32602, and an unknown method with -32601", async () => {
		const unknown = await send(request("tools/call", { name: "nope" }));
		const bad = await send(
			request("tools/call", { arguments: [], name: "fooGet" }),
		);
		const method = await send(request("resources/list"));

		expect(unknown.body).toMatchObject({ error: { code: -32602 } });
		expect(bad.body).toMatchObject({ error: { code: -32602 } });
		expect(method.body).toMatchObject({ error: { code: -32601 }, id: 7 });
		expect(method.status).toBe(200);
	});

	it("refuses what is not one JSON-RPC 2.0 message with 400", async () => {
		for (const message of [
			[request("ping")],
			"ping",
			null,
			{ id: 1, method: "ping" },
			{ id: 1, jsonrpc: "2.0" },
		]) {
			const answer = await send(message);
			expect(answer.status, JSON.stringify(message)).toBe(400);
			expect(answer.body).toMatchObject({ error: { code: -32600 }, id: null });
		}
	});
});

describe("mcpOpenRpcParse", () => {
	it("returns the message, or null for a body that is not JSON", () => {
		expect(mcpOpenRpcParse('{"a":1}')).toEqual({ message: { a: 1 } });
		expect(mcpOpenRpcParse("{")).toBeNull();
		expect(mcpOpenRpcParseFailure()).toMatchObject({
			body: { error: { code: -32700 } },
			status: 400,
		});
	});
});
