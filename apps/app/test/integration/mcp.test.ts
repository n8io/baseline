import { authnMemoryTokenFetch } from "@n8io/baseline-authn";
import { describe, expect, it } from "vitest";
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
		const api = await fetch(new URL("/api/v1/nothing-here", server.url).href, {
			headers: { authorization: `Bearer ${token}` },
		});
		expect(api.status).not.toBe(401);
	});
});
