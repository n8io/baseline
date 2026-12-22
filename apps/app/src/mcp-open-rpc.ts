// The MCP's JSON-RPC 2.0 messages over Streamable HTTP (revisions 2025-03-26, 2025-06-18 and
// 2025-11-25), stateless: no session, no stream, one JSON answer per request. Part of the `mcp` Piece.
import {
	type McpTool,
	mcpTelemetryRequestRun,
	mcpTelemetryValues,
	mcpToolListed,
} from "@n8io/baseline-mcp";
import {
	McpOpenCallArgumentError,
	type McpOpenCallResult,
} from "./mcp-open-call.ts";
import type { McpOpenJson } from "./mcp-open-operation.ts";

/** Newest first: the one `initialize` answers when the client names none of them. */
export const mcpOpenRpcProtocolVersions = [
	"2025-11-25",
	"2025-06-18",
	"2025-03-26",
] as const;

/** What a client shows for the server and tells the model about it. */
export type McpOpenAbout = {
	/** What the server is for and what its tools hold, one line; `serverInfo.description`. */
	description?: string | null;
	/** How to use the tools together; the top-level `instructions` of `initialize`. */
	instructions?: string | null;
	/** The name a client shows; `serverInfo.title`. */
	title?: string | null;
};

/** What the server behind the messages is and does. */
export type McpOpenServer = {
	about?: McpOpenAbout | null;
	/** Runs one tool as the signed-in Actor; throws a `McpOpenCallArgumentError` for arguments it cannot use. */
	call: (input: {
		args: McpOpenJson;
		tool: McpTool;
	}) => Promise<McpOpenCallResult>;
	name: string;
	tools: () => Promise<readonly McpTool[]>;
	version: string;
};

/** An HTTP answer: `body` is `null` for 202 with no body. */
export type McpOpenAnswer = {
	readonly body: unknown;
	readonly status: 200 | 202 | 400;
};

const parseError = -32700;
const invalidRequest = -32600;
const methodNotFound = -32601;
const invalidParams = -32602;

const isObject = (value: unknown): value is McpOpenJson =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const failure = ({
	code,
	id,
	message,
	status,
}: {
	code: number;
	id: unknown;
	message: string;
	status: 200 | 400;
}): McpOpenAnswer => ({
	body: { error: { code, message }, id, jsonrpc: "2.0" },
	status,
});

const success = (id: unknown, result: unknown): McpOpenAnswer => ({
	body: { id, jsonrpc: "2.0", result },
	status: 200,
});

const toolCall = async ({
	id,
	params,
	server,
}: {
	id: unknown;
	params: McpOpenJson;
	server: McpOpenServer;
}): Promise<McpOpenAnswer> => {
	const { arguments: args, name } = params;
	const tool = (await server.tools()).find((item) => item.name === name);
	if (tool === undefined) {
		return failure({
			code: invalidParams,
			id,
			message: `Unknown tool: ${String(name)}`,
			status: 200,
		});
	}
	if (args !== undefined && !isObject(args)) {
		return failure({
			code: invalidParams,
			id,
			message: "arguments must be an object",
			status: 200,
		});
	}
	// A failed call is a tool result with isError, which the model can read and act on, not a protocol error.
	const result = await server
		.call({ args: args ?? {}, tool })
		.catch(
			(error: unknown): McpOpenCallResult =>
				error instanceof McpOpenCallArgumentError
					? { isError: true, text: error.message }
					: { isError: true, text: "The tool could not run." },
		);
	return success(id, {
		content: [{ text: result.text, type: "text" }],
		isError: result.isError,
	});
};

const methodAnswer = async ({
	id,
	method,
	params,
	server,
}: {
	id: unknown;
	method: string;
	params: McpOpenJson;
	server: McpOpenServer;
}): Promise<McpOpenAnswer> => {
	switch (method) {
		case "initialize": {
			const asked = params["protocolVersion"];
			const { description, instructions, title } = server.about ?? {};
			return success(id, {
				capabilities: { tools: { listChanged: false } },
				...(instructions ? { instructions } : {}),
				protocolVersion:
					mcpOpenRpcProtocolVersions.find((version) => version === asked) ??
					mcpOpenRpcProtocolVersions[0],
				serverInfo: {
					...(description ? { description } : {}),
					name: server.name,
					...(title ? { title } : {}),
					version: server.version,
				},
			});
		}
		case "ping":
			return success(id, {});
		case "tools/list":
			return success(id, { tools: (await server.tools()).map(mcpToolListed) });
		case "tools/call":
			return toolCall({ id, params, server });
		default:
			return failure({
				code: methodNotFound,
				id,
				message: `Method not found: ${method}`,
				status: 200,
			});
	}
};

// The `error.type` an answer reports: a failed tool call is `tool_error`, a JSON-RPC error is its code.
const answerErrorType = (answer: McpOpenAnswer): string | null => {
	const body = answer.body;
	if (!isObject(body)) return null;
	const { error, result } = body;
	if (isObject(error)) {
		return typeof error["code"] === "number" ? String(error["code"]) : "error";
	}
	return isObject(result) && result["isError"] === true
		? mcpTelemetryValues.toolError
		: null;
};

/**
 * Answers one JSON-RPC message. A notification or a response gets 202 and no body; a request gets
 * its result or a JSON-RPC error, and a message that is not JSON-RPC 2.0 gets 400. Supports
 * `initialize`, `ping`, `tools/list` and `tools/call`; the server declares the `tools` capability
 * alone, with no list change notifications, so there is no other method to answer.
 */
export const mcpOpenRpcAnswerCreate = async ({
	message,
	protocolVersion,
	server,
}: {
	message: unknown;
	/** The `MCP-Protocol-Version` header the client sent, for the span. */
	protocolVersion?: string | null;
	server: McpOpenServer;
}): Promise<McpOpenAnswer> => {
	if (
		!isObject(message) ||
		message["jsonrpc"] !== "2.0" ||
		(typeof message["method"] !== "string" &&
			message["result"] === undefined &&
			message["error"] === undefined)
	) {
		return failure({
			code: invalidRequest,
			id: null,
			message: "Invalid Request: send one JSON-RPC 2.0 message",
			status: 400,
		});
	}
	const { id, method } = message;
	if (id === undefined || typeof method !== "string") {
		return { body: null, status: 202 };
	}
	const params = isObject(message["params"]) ? message["params"] : {};
	return mcpTelemetryRequestRun({
		errorType: answerErrorType,
		id,
		method,
		params,
		protocolVersion: protocolVersion ?? null,
		toolNames:
			method === "tools/call"
				? (await server.tools()).map((tool) => tool.name)
				: [],
		work: () => methodAnswer({ id, method, params, server }),
	});
};

/** The JSON-RPC error for a body that is not JSON. */
export const mcpOpenRpcParseFailure = (): McpOpenAnswer =>
	failure({
		code: parseError,
		id: null,
		message: "Parse error: the body is not JSON",
		status: 400,
	});

/** The message in a request body, or `null` when the body is not JSON. */
export const mcpOpenRpcParse = (text: string): { message: unknown } | null => {
	try {
		return { message: JSON.parse(text) };
	} catch {
		return null;
	}
};
