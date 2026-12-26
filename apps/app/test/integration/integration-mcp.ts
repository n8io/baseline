import { authnCreate } from "@n8io/baseline-authn";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import type { McpToolListed } from "@n8io/baseline-mcp";
import { actorFromClaims } from "../../src/actor-from-claims.ts";
import { productionServerMemoryUse } from "./production-server-memory.ts";

// Posts one JSON-RPC message to a served Project's /mcp. Part of the `mcp` Piece.
export const integrationMcpEndpoint = (baseUrl: string): string =>
	new URL("/mcp", baseUrl).href;

export const integrationMcpRpc = ({
	message,
	token,
	url,
}: {
	message: unknown;
	token?: string;
	url: string;
}): Promise<Response> =>
	fetch(integrationMcpEndpoint(url), {
		body: JSON.stringify(message),
		headers: {
			accept: "application/json, text/event-stream",
			"content-type": "application/json",
			...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
		},
		method: "POST",
	});

/** A token the Server's MCP accepts: the same memory issuer and secret as the Server, the MCP's audience. */
export const integrationMcpTokenCreate = async ({
	scopes,
	url,
}: {
	scopes: readonly string[];
	url: string;
}): Promise<string> => {
	const secret = process.env["AUTHN_SECRET"];
	if (secret === undefined) throw new Error("AUTHN_SECRET is not loaded");
	const authn = await authnCreate({
		actorFromClaims: actorFromClaims,
		audience: integrationMcpEndpoint(url),
		clientId: "dev",
		clientSecret: "x",
		issuerUrl: "memory://",
		memoryIssuerAllowed: true,
		origin: new URL(url).origin,
		secret,
	});
	return authnTestTokenCreate({
		actor: { id: "dev-admin", kind: "user", scopes: [...scopes] },
		authn,
	});
};

/** The production build on memory adapters for a whole test file, with its /mcp address and a way to call it. */
export const integrationMcpServerUse = () => {
	const server = productionServerMemoryUse();
	const rpc = (input: { message: unknown; token?: string }) =>
		integrationMcpRpc({ ...input, url: server.url });
	return {
		endpoint: () => integrationMcpEndpoint(server.url),
		rpc,
		server,
		/** The tools a client reads from `tools/list`. */
		toolsList: async (): Promise<readonly McpToolListed[]> => {
			const res = await rpc({
				message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
				token: await integrationMcpTokenCreate({ scopes: [], url: server.url }),
			});
			const body = (await res.json()) as {
				result: { tools: readonly McpToolListed[] };
			};
			return body.result.tools;
		},
	};
};
