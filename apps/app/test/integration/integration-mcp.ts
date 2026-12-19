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

/** The production build on memory adapters for a whole test file, with its /mcp address and a way to call it. */
export const integrationMcpServerUse = () => {
	const server = productionServerMemoryUse();
	return {
		endpoint: () => integrationMcpEndpoint(server.url),
		rpc: (input: { message: unknown; token?: string }) =>
			integrationMcpRpc({ ...input, url: server.url }),
		server,
	};
};
