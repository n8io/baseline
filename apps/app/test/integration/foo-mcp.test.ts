// The MCP of the Template's foo context.
import { describe, expect, it } from "vitest";
import { fooScopes } from "../../src/contexts/foo/index.ts";
import {
	integrationMcpServerUse,
	integrationMcpTokenCreate,
} from "./integration-mcp.ts";

// The production build on memory adapters, driven over HTTP.
const { rpc, server } = integrationMcpServerUse();

const mcpTokenCreate = () =>
	integrationMcpTokenCreate({ scopes: fooScopes, url: server.url });

const toolsCall = async ({ args, name }: { args: unknown; name: string }) => {
	const res = await rpc({
		message: {
			id: 1,
			jsonrpc: "2.0",
			method: "tools/call",
			params: { arguments: args, name },
		},
		token: await mcpTokenCreate(),
	});
	return (await res.json()) as {
		result: { content: { text: string }[]; isError: boolean };
	};
};

describe("MCP tools over foo on the production build", () => {
	it("lists the API's reads as tools, and no write", async () => {
		const res = await rpc({
			message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
			token: await mcpTokenCreate(),
		});
		const { result } = (await res.json()) as {
			result: { tools: { name: string }[] };
		};
		const names = result.tools.map((tool) => tool.name);

		expect(res.status).toBe(200);
		expect(names).toContain("fooList");
		expect(names).toContain("fooGet");
		expect(names).not.toContain("fooCreate");
		expect(names).not.toContain("fooDelete");
	});

	it("runs a read tool through the API's own route as the token's Actor", async () => {
		const { result } = await toolsCall({ args: {}, name: "fooList" });

		expect(result.isError).toBe(false);
		expect(JSON.parse(result.content[0]?.text ?? "")).toHaveProperty("items");
	});

	it("reports an API refusal as a failed tool result, not a protocol error", async () => {
		const { result } = await toolsCall({
			args: { fooId: "no-such-foo" },
			name: "fooGet",
		});

		expect(result.isError).toBe(true);
	});
});
