import { authnCreate, authnMemoryTokenFetch } from "@n8io/baseline-authn";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import { describe, expect, it } from "vitest";
import { actorFromClaims } from "../../src/actor-from-claims.ts";
import { fooScopes } from "../../src/contexts/foo/index.ts";
import { productionServerMemoryUse } from "./production-server-memory.ts";

// The production build on memory adapters, driven over HTTP.
const server = productionServerMemoryUse();

const endpoint = () => new URL("/mcp", server.url).href;

const rpc = ({ message, token }: { message: unknown; token?: string }) =>
	fetch(endpoint(), {
		body: JSON.stringify(message),
		headers: {
			accept: "application/json, text/event-stream",
			"content-type": "application/json",
			...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
		},
		method: "POST",
	});

// A token the Server's MCP accepts: the same memory issuer and secret as the Server, the MCP's audience.
const mcpTokenCreate = async () => {
	const secret = process.env["AUTHN_SECRET"];
	if (secret === undefined) throw new Error("AUTHN_SECRET is not loaded");
	const authn = await authnCreate({
		actorFromClaims: actorFromClaims,
		audience: endpoint(),
		clientId: "dev",
		clientSecret: "x",
		issuerUrl: "memory://",
		memoryIssuerAllowed: true,
		origin: new URL(server.url).origin,
		secret,
	});
	return authnTestTokenCreate({
		actor: { id: "dev-admin", kind: "user", scopes: [...fooScopes] },
		authn,
	});
};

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

describe("MCP on the production build", () => {
	it("publishes its protected-resource metadata without a token, with its own URL as the resource", async () => {
		const res = await fetch(
			new URL("/.well-known/oauth-protected-resource/mcp", server.url).href,
		);

		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			bearer_methods_supported: ["header"],
			resource: endpoint(),
		});
	});

	it("challenges a request with no token, pointing at that metadata", async () => {
		const res = await rpc({
			message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
		});

		expect(res.status).toBe(401);
		expect(res.headers.get("www-authenticate")).toBe(
			`Bearer resource_metadata="${new URL("/.well-known/oauth-protected-resource/mcp", server.url).href}"`,
		);
	});

	it("refuses a token minted for the API", async () => {
		const { token } = await authnMemoryTokenFetch({
			baseUrl: server.url,
			clientId: "dev-client",
		});
		const res = await rpc({
			message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
			token,
		});

		expect(res.status).toBe(401);
		// The API takes that same token.
		const api = await fetch(new URL("/api/v1/foos", server.url).href, {
			headers: { authorization: `Bearer ${token}` },
		});
		expect(api.status).not.toBe(401);
	});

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

	it("keeps the core API's own routes where they were", async () => {
		const res = await fetch(new URL("/api/v1/openapi.json", server.url).href);
		const document = (await res.json()) as { paths: Record<string, unknown> };

		expect(res.status).toBe(200);
		expect(Object.keys(document.paths).some((p) => p.includes("mcp"))).toBe(
			false,
		);
	});
});
